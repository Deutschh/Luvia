# Integração BLE real — implementação e validação

Data: 27/11/2026. Escopo: uma luva, aplicativo em primeiro plano e tela ligada. Reconhecimento de Libras e rastreador do dashboard não foram incorporados.

## Compatibilidade comprovada

- Expo 54.0.36, React Native 0.81.5, React 19.1.0 e configuração New Architecture existente preservados.
- `react-native-ble-plx` fixado em **3.5.1**; plugin Expo com `neverForLocation: true`, sem modos BLE em background.
- `expo-file-system ~19.0.24` e `expo-sharing ~14.0.8` no mesmo Development Build.
- Uma compilação EAS Android concluída: [9f9fcd4f-2a65-435a-8da8-debaca01c3a5](https://expo.dev/accounts/luviaa/projects/Luvia/builds/9f9fcd4f-2a65-435a-8da8-debaca01c3a5).
- Instalado por USB no Galaxy S26 SM-S942B, Android 17/API 37, package `com.joaopedro.luvia.dev`.
- Inicialização nativa comprovada no aparelho em logcat às 16:31:13: `supported=true, bluetoothState=PoweredOn, fileSystemAvailable=true, sharingAvailable=true`.
- O probe temporário `nativeGate.ts` foi removido após o gate. O serviço final inicializa o BLE sob demanda.
- Não houve upgrade de Expo, React Native ou alteração de New Architecture. Não foi necessária segunda compilação para a implementação TypeScript.

[APK Development Build](https://expo.dev/artifacts/eas/MCR5-czdNHV7iAu3V7JPv0EDI-iLxKh4w1Eltc3YT7M.apk).
SHA-256: `1056C2A15CEE0ED175D1D33AD1FF2D88C92385CE341C7F5D54E2E0F1AB519643`.

Backup anterior à implementação:
`C:\Users\wneve\Documents\TesteLuvia\backups\app-before-real-ble-20261127\reference.zip`.
SHA-256: `4EE9F0AAA043BB090596134C9AD727EF314B52194AD4C826DFAA1BE3AD10F312`.
A referência contém os arquivos rastreados de App/docs/README antes das mudanças; dados locais e segredos não foram incluídos.

## Arquitetura e parâmetros

`GlovesProvider` mantém um serviço por sessão do aplicativo. Não há estado BLE dentro de AuthContext. Logout/troca de conta invalida callbacks, limpa histórico e encerra conexões; desmontagem libera gerenciador e recursos. API/banco/autenticação permanecem independentes.

O serviço mantém mapa por identificador BLE: subscriptions, timers, continuidade, sequência, uptime, histórico e métricas independentes. `maxConnections=1` nesta fase; testes com duas sessões confirmam isolamento. Habilitar duas luvas exige validação física posterior e revisão do limite configurado.

Aquisição: todas as notificações válidas, na frequência original. Histórico: 7.500 amostras/dispositivo (aproximadamente cinco minutos a 25 Hz), sobrescrita circular. Não é gravação ilimitada nem sincronização entre relógios. Datas Unix do celular e tempos monotônicos de recepção são armazenados junto ao uptime original.

React recebe resumos de conexão/calibração/disponibilidade quando mudam, sensores em até 10 Hz e diagnóstico em até 5 Hz. A árvore inteira não é atualizada a cada amostra de 25 Hz.

Parâmetros centralizados em `App/src/ble/protocol.ts`, substituíveis via opções do serviço:

| Parâmetro | Inicial |
| --- | ---: |
| Busca | 15.000 ms |
| Conexão | 10.000 ms |
| Descoberta GATT / negociação | 10.000 ms |
| Primeiro pacote válido após inscrição | 5.000 ms |
| Telemetria interrompida | mais de 1.000 ms sem amostra nova |
| Atualização visual de sensores | 100 ms |
| Histórico | 7.500 amostras |
| Reconexão automática | três tentativas, esperas 1 / 2 / 4 s |

GATT conectado é diferente de telemetria ativa. Após timeout inicial o usuário vê “Conectada · sem telemetria” e pode reconectar/desconectar; o monitor permanece apto a recuperar se chegar pacote válido tardio. Versão incompatível e MTU insuficiente têm diagnóstico próprio. Inválidos não derrubam o link. Duplicados não mantêm artificialmente um fluxo ativo.
Reconexão automática só ocorre em primeiro plano; desconexão manual, cancelamento e logout encerram tentativas. A tela bloqueada não faz parte da validação.

## Instalar e iniciar no Galaxy S26 por USB

O APK desta execução já foi instalado. Para reinstalar a mesma versão, sem apagar os dados:

```powershell
$adbLuvia = "$env:LOCALAPPDATA/Android/Sdk/platform-tools/adb.exe"
& $adbLuvia devices -l
& $adbLuvia install -r -t 'C:/Users/wneve/Documents/TesteLuvia/.ble-implementation/artifacts/Luvia-development-ble.apk'
& $adbLuvia reverse tcp:8081 tcp:8081
Set-Location 'C:/Users/wneve/Documents/Luvia/App'
$env:APP_VARIANT = 'development'
npx expo start --dev-client --localhost --port 8081
```

Em outro terminal, após o Metro iniciar:

```powershell
$adbLuvia = "$env:LOCALAPPDATA/Android/Sdk/platform-tools/adb.exe"
& $adbLuvia shell am start -a android.intent.action.VIEW -d 'luvia-dev://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8081' com.joaopedro.luvia.dev
```

Não iniciar outro Metro se a porta 8081 já estiver servindo este projeto. Manter USB/depuração autorizada. Abrir **Luvia Dev**, fazer login normalmente, entrar em **Luvas**. Expo Go não suporta este módulo nativo; Web mostra erro explícito ao tentar BLE.

1. Ligar a luva e desconectá-la do nRF Connect/outro cliente BLE.
2. Em Luvas, selecionar Esquerda ou Direita e tocar **Procurar luvas próximas**.
3. Autorizar **Dispositivos próximos** no Android. Android até 11 usa permissão de localização; pode exigir o serviço de localização ligado.
4. Buscar por serviço. Se não encontrar, tocar **Busca diagnóstica sem filtro**. Selecionar o dispositivo correto mesmo que esteja sem nome; o GATT será verificado.
5. Escolher a mão temporária do protótipo e tocar o dispositivo. A mão enviada no pacote permanece 0; não é reprovisionamento.
6. Esperar **Transmitindo**. Abrir **Diagnóstico BLE** da mão correspondente. Se o firmware informar outra mão, selecionar essa mão no painel.
7. Conferir MTU >=69, pacotes válidos/s perto de 25, sequência/uptime avançando, bateria **Indisponível** e tamanho validado pelo decoder de 66 bytes.
8. Mover cada dedo isoladamente e observar seus cinco Flex 0–1000/%. Mover a mão e observar quaternion, aceleração e gyro. Conferir SYS/G/A/M e flags.
9. Desconectar e reconectar manualmente; desligar/religar a luva para testar a detecção de perda e reconexão limitada.
10. Manter pelo menos cinco minutos contínuos em primeiro plano com tela ligada. Conferir taxa, inválidos, perdas estimadas e idade do último pacote.
11. Tocar **Exportar histórico local (JSON)**. Escolher um destino local no compartilhamento nativo, por exemplo um gerenciador de arquivos disponível. O destino é decisão do usuário; não há upload automático.
12. Guardar o JSON junto às observações dos movimentos e horário do teste.

A exportação copia a janela circular antes das operações assíncronas e não interrompe a aquisição. Inclui Base64 original, campos decodificados sem conversão, timestamps, sequência, mão original/atribuída, calibração, flags, bateria e unidades. O arquivo temporário fica no cache até limpeza pelo sistema; cancelar a folha de compartilhamento não apaga o histórico.

## Testes automatizados e limites da validação

Executar em `App`:

```powershell
npm test -- --watch=false
npm run typecheck
node node_modules/eslint/bin/eslint.js src --no-cache
```

Cobertura: fixture binária conhecida LE, todos os campos, Base64 inválido, tamanho/versão/faixas/floats não finitos, flags reservados, bateria 255, wrap/gaps/duplicados/reinício; histórico limitado e preservação de valores; scan filtrado/fallback/GATT, timeout inicial e recuperação, MTU baixo/desconhecido, permissões por versão, cancelamento, callbacks tardios, três reconexões, foreground, isolamento de duas sessões, logout e concorrência; exportação local com notificações concorrentes, indisponibilidade e falha de escrita.

A compilação e inicialização nativa no S26 foram comprovadas. **Isso não valida a comunicação com a luva física.** Recebimento real, resposta dos sensores, exportação pelo destino escolhido e estabilidade de cinco minutos dependem do ensaio físico acima. iOS não foi validado. Não são suportados streaming garantido em background, reconhecimento, sincronização de duas luvas, posição absoluta ou medição da bateria.

## Resultado desta execução

- **37 testes aprovados em cinco suítes** (decoder/continuidade/histórico, serviço, permissões, exportação e interface).
- TypeScript: `npm run typecheck` aprovado.
- ESLint: zero erros; cinco avisos preexistentes de itens não usados em `settings.tsx`, preservados.
- Metro: bundle Android completo com `transform.routerRoot=src/app` compilado com HTTP 200, incluindo provider, serviço e adapter nativo.
- Teste de interface com fixture: tela Luvas, Flex, diagnóstico expandido, estado após desconexão e fallback de busca renderizados sem exceções. Isso usa transport simulado e não substitui teste físico.
- `git diff --check` aprovado. API, serviços HTTP, AuthContext, Settings e navegação compartilhada não alterados pela integração.
- Firmware `src/main.cpp` preservado: SHA-256 `230DD38FC7A4537E4A5B6AED50EF119F9584059EC19A24C2C78E0437FBE80C68`.
- Após o gate nativo o celular deixou de aparecer em `adb devices`. A interface final no Android e o ensaio BLE real de cinco minutos não foram observados nesta execução.

## Arquivos desta integração

Caminhos relativos à raiz `C:/Users/wneve/Documents/Luvia`:

| Ação | Arquivo |
| --- | --- |
| Modificado | `App/app.json` — plugin BLE/permissões nativas |
| Modificado | `App/package.json` — dependências e scripts de teste |
| Modificado | `App/package-lock.json` — resolução das dependências |
| Criado | `App/jest.config.js` |
| Modificado | `App/src/app/_layout.tsx` — provider BLE, sem mudar guards |
| Modificado | `App/src/app/gloves.tsx` |
| Modificado | `App/src/app/home.tsx` — estados de conexão |
| Modificado | `App/src/app/translate.tsx` — estados reais; tradução continua futura |
| Criado | `App/src/types/glove.ts` |
| Criado | `App/src/contexts/GlovesContext.tsx` |
| Criado | `App/src/hooks/useGloves.ts` |
| Criado | `App/src/components/GloveDevicePicker.tsx` |
| Criado | `App/src/components/GloveDiagnostics.tsx` |
| Criado | `App/src/ble/protocol.ts` |
| Criado | `App/src/ble/decoder.ts` |
| Criado | `App/src/ble/continuity.ts` |
| Criado | `App/src/ble/telemetryStore.ts` |
| Criado | `App/src/ble/bleService.ts` |
| Criado | `App/src/ble/transportTypes.ts` |
| Criado | `App/src/ble/transport.native.ts` |
| Criado | `App/src/ble/transport.web.ts` |
| Criado | `App/src/ble/transport.ts` |
| Criado | `App/src/ble/permissions.ts` |
| Criado | `App/src/ble/diagnosticExport.ts` |
| Criado | `App/src/ble/shareDiagnostics.native.ts` |
| Criado | `App/src/ble/shareDiagnostics.ts` |
| Criado | `App/src/ble/__tests__/fixtures.ts` |
| Criado | `App/src/ble/__tests__/fakeTransport.ts` |
| Criado | `App/src/ble/__tests__/decoder.test.ts` |
| Criado | `App/src/ble/__tests__/service.test.ts` |
| Criado | `App/src/ble/__tests__/permissions.test.ts` |
| Criado | `App/src/ble/__tests__/shareDiagnostics.test.ts` |
| Criado | `App/src/ble/__tests__/interface.test.js` |
| Modificado | `README.md` |
| Substituído pelo contrato físico | `docs/ble-protocol.md` |
| Criado a partir do original arquivado | `docs/ble-protocol-proposal-42bytes.md` |
| Criado | `docs/ble-integration-validation.md` |

O arquivo temporário `App/src/ble/nativeGate.ts` foi criado para comprovação e removido após o teste. `app.json`, lockfile e dependências nativas já haviam sido incluídos no commit local `12eda88` durante a execução; constam aqui para registrar o escopo completo. Alterações paralelas em Settings e navegação compartilhada foram preservadas.

Artefatos fora do repositório: backup indicado acima; APK e patches de aplicação em `C:/Users/wneve/Documents/TesteLuvia/.ble-implementation/`. Nenhum arquivo do firmware, dashboard Web Serial ou API foi modificado.
