# Luvia Telemetry V1 — firmware físico de 66 bytes

Fonte de verdade: `Flex - test/src/main.cpp`, auditado em 27/11/2026. Este contrato substitui, para a integração real, a [proposta histórica de 42 bytes](ble-protocol-proposal-42bytes.md). Não combinar os dois formatos.

## Serviço e transporte

| Campo | Valor atual |
| --- | --- |
| Nome configurado | `LUVIA-TEST` (pode não estar presente no advertising recebido) |
| Service UUID | `12345678-1234-1234-1234-1234567890ab` |
| Characteristic UUID | `abcdefab-1234-5678-1234-abcdefabcdef` |
| Propriedades | READ e NOTIFY |
| Pacote | exatamente 66 bytes, Little Endian |
| Frequência alvo | aproximadamente 25 Hz |
| MTU solicitado | 128 |
| ATT MTU mínimo | 69 (66 de dados + 3 do cabeçalho ATT) |

Buscar preferencialmente pelo Service UUID. A busca diagnóstica sem filtro permite encontrar dispositivos cujo advertising não anuncia esse serviço. Nome não comprova compatibilidade: após conectar, descobrir serviço e característica NOTIFY. Isso não é autenticação criptográfica da luva.

Solicitar MTU não prova negociação. No Android, o aplicativo verifica o valor efetivo retornado e rejeita valores menores que 69 ou desconhecidos. Android 14+ pode negociar 517 independentemente do valor solicitado. No iOS a negociação é automática; a implementação está preparada, mas ainda não foi compilada nem validada fisicamente nessa plataforma.

A luva transmite automaticamente quando conectada. Não há comandos START_STREAM, Device Info ou característica WRITE neste firmware. O valor inicial READ pode ser o texto `LUVIA_V1_READY`; o cliente usa NOTIFY e valida cada pacote binário. A sequência avança mesmo sem cliente conectado, portanto o primeiro pacote não precisa ser zero. Não há remontagem de fragmentos nesta integração.

## Layout binário

| Offset | Tipo LE | Campo |
| --- | --- | --- |
| 0 | UInt8 | versão = 1 |
| 1 | UInt8 | mão: 0 sem identificação, 1 esquerda, 2 direita |
| 2–5 | UInt32 | sequência |
| 6–9 | UInt32 | uptime em ms |
| 10–19 | 5 × UInt16 | Flex normalizados 0–1000 |
| 20–35 | 4 × Float32 | quaternion W, X, Y, Z |
| 36–47 | 3 × Float32 | aceleração linear X, Y, Z, m/s² |
| 48–59 | 3 × Float32 | gyro X, Y, Z, graus/s |
| 60 | UInt8 | calibração SYS, 0–3 |
| 61 | UInt8 | calibração gyro, 0–3 |
| 62 | UInt8 | calibração acelerômetro, 0–3 |
| 63 | UInt8 | calibração magnetômetro, 0–3 |
| 64 | UInt8 | flags |
| 65 | UInt8 | bateria: 0–100 ou 255 = indisponível |

Flex: polegar GPIO7, indicador GPIO4, médio GPIO5, anelar GPIO6, mindinho GPIO15.
Flags: bit 0 BNO055 disponível; bit 1 todos os Flex calibrados. Bits restantes são preservados no byte original, sem interpretação inventada.
255 na bateria jamais significa 100%.

## Unidades verificadas e BNO055

Biblioteca instalada no projeto PlatformIO: Adafruit BNO055 **1.6.4**, arquivo
`.pio/libdeps/esp32-s3-devkitc-1/Adafruit BNO055/Adafruit_BNO055.cpp`.

O firmware chama `getQuat()`, `getVector(VECTOR_LINEARACCEL)` e `getVector(VECTOR_GYROSCOPE)`.
Na implementação instalada, `getVector` divide aceleração por 100 e gyro por 16, retornando m/s² e **°/s**.
O `begin()` reinicia o sensor; a configuração alternativa de unidades em `UNIT_SEL` está comentada.
A conversão para rad/s em `getEvent()` não se aplica: esse método não é usado para o pacote.
O aplicativo preserva os valores recebidos, sem converter, normalizar quaternion, remapear eixos ou reconstruir trajetória.

O modo atual é **IMUPLUS**, acelerômetro + gyro, sem magnetômetro na fusão. Yaw é relativo e pode derivar. MAG = 0 não bloqueia a telemetria. O aplicativo exibe os quatro níveis recebidos e os flags, sem inventar um indicador de precisão ou exigir calibração magnética.

## Decoder e continuidade

`App/src/ble/decoder.ts` é independente de React. Valida Base64, tamanho exato, versão, mão, faixas de Flex/calibração/bateria e finitude dos floats. Retorna erro tipado; um pacote inválido não encerra a conexão. Não corrige silenciosamente dados fora da faixa.

`continuity.ts` trata wrap UInt32, saltos, duplicados e ordem antiga. Retrocesso de sequência e uptime precisa de uma segunda amostra coerente para confirmar reinício dentro da mesma conexão; o primeiro retrocesso fica marcado como suspeito. Entre reconexões, os contadores são comparados para sinalizar possível reinício, sem contar o período desconectado como perda de notificações. Perdas são estimativas, não medidas de rádio.

O histórico e os callbacks preservam cada notificação decodificada, inclusive duplicados/fora de ordem identificados. Somente amostras novas atualizam o último valor e a atividade do streaming. O byte original da mão é mantido; atribuição manual de mão 0 é metadado temporário. Mão 1/2 tem prioridade. Conflito entre dispositivos não sobrescreve a outra sessão.
