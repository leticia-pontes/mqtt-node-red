# Arquitetura — IoT Casa

## Índice

- [Visão geral](#visão-geral)
- [Decisões de tecnologia](#decisões-de-tecnologia)
- [Organização dos tópicos MQTT](#organização-dos-tópicos-mqtt)
- [Fluxo de dados](#fluxo-de-dados)
- [Detalhamento do fluxo Node-RED](#detalhamento-do-fluxo-node-red)
- [Simulador de dispositivos](#simulador-de-dispositivos)
- [Dashboard](#dashboard)
- [Controle de dispositivos](#controle-de-dispositivos)
- [Configuração do broker](#configuração-do-broker)
- [Limitações e melhorias futuras](#limitações-e-melhorias-futuras)

---

## Visão geral

O sistema é composto por três camadas independentes que se comunicam exclusivamente via protocolo MQTT:

```
┌─────────────────────────────────────────────────────────┐
│  Camada de dispositivos                                  │
│  Sensores simulados publicam dados a cada 3 segundos    │
└────────────────────────┬────────────────────────────────┘
                         │ MQTT publish
                         ▼
┌─────────────────────────────────────────────────────────┐
│  Camada de transporte                                    │
│  Eclipse Mosquitto — broker central                     │
└────────────────────────┬────────────────────────────────┘
                         │ MQTT subscribe / publish
                         ▼
┌─────────────────────────────────────────────────────────┐
│  Camada de orquestração e visualização                  │
│  Node-RED processa, roteia e exibe os dados             │
└─────────────────────────────────────────────────────────┘
```

Essa separação garante que cada camada pode ser substituída ou escalada de forma independente. O broker nunca conhece a lógica de negócio, e os dispositivos nunca conhecem o dashboard.

---

## Decisões de tecnologia

### Eclipse Mosquitto como broker

O Mosquitto foi escolhido por ser o broker MQTT mais difundido em ambientes IoT, com baixo consumo de memória, suporte completo ao protocolo MQTT 3.1.1 e 5.0, e instalação nativa no Linux. Para este projeto, roda como serviço do sistema (`systemd`), sem necessidade de Docker.

### Node-RED como orquestrador

O Node-RED foi escolhido por ser a ferramenta solicitada no desafio e por oferecer:

- Programação visual que facilita a demonstração da arquitetura
- Integração nativa com MQTT via nodes `mqtt in` e `mqtt out`
- Ecossistema rico de nodes para processamento e dashboard
- Exportação do fluxo em JSON, versionável no Git

### @flowfuse/node-red-dashboard

O `node-red-dashboard` original foi descontinuado em junho de 2024 por ser baseado em Angular v1. O `@flowfuse/node-red-dashboard` é o sucessor oficial, reconstruído do zero com Vue.js e Vuetify, mantido ativamente pela FlowFuse.

### Simulador em Node.js com mqtt.js

O simulador usa a biblioteca `mqtt.js` por ser a implementação de referência do protocolo MQTT para Node.js. Os valores simulados usam uma variação incremental (random walk) ao invés de valores aleatórios puros, o que produz séries temporais mais realistas e visualmente interessantes no dashboard.

---

## Organização dos tópicos MQTT

### Padrão adotado

```
casa/{ambiente}/{tipo_sensor}
```

Onde:
- `casa` — namespace fixo do projeto, isola este sistema de outros na mesma rede
- `{ambiente}` — localização física do sensor (sala, quarto, cozinha, garagem)
- `{tipo_sensor}` — grandeza medida (temperatura, umidade, movimento, luminosidade)

### Tópicos de telemetria

```
casa/sala/temperatura
casa/sala/umidade
casa/quarto/temperatura
casa/cozinha/movimento
casa/garagem/luminosidade
```

### Tópicos de comando

```
casa/{ambiente}/{atuador}/cmd
```

Exemplo:

```
casa/sala/luz/cmd
```

A convenção `/cmd` no sufixo diferencia mensagens de controle das mensagens de telemetria. Isso permite que o Node-RED use filtros de tópico distintos para cada fluxo de dados e evita que comandos sejam confundidos com leituras de sensores.

### Por que não usar um tópico único?

Uma abordagem alternativa seria publicar todos os dados em `casa/sensores` com o ambiente e tipo dentro do payload JSON. Essa abordagem foi descartada porque:

1. Impede o uso de wildcards MQTT para subscrições seletivas (ex: `casa/sala/#` para monitorar apenas a sala)
2. Dificulta o roteamento no Node-RED — seria necessário inspecionar o payload para determinar o destino
3. Vai contra a convenção do protocolo MQTT, que usa o tópico como endereço semântico da mensagem

### QoS e retain

| Configuração | Valor | Justificativa |
|---|---|---|
| QoS telemetria | 1 | Garante entrega ao menos uma vez. QoS 0 poderia perder leituras; QoS 2 seria overhead desnecessário para dados de sensor |
| QoS comandos | 1 | Comandos de controle não podem ser perdidos, mas a duplicação eventual é tolerável (idempotente) |
| Retain telemetria | true | Novo subscriber recebe imediatamente o último valor conhecido, sem esperar o próximo ciclo de publicação |
| Retain comandos | false | Comandos são eventos pontuais — não faz sentido um novo subscriber receber um comando antigo |

---

## Fluxo de dados

### Telemetria (dispositivo → dashboard)

```
Dispositivo
  └─ publica JSON em casa/{ambiente}/{tipo}
       └─ Mosquitto roteia para subscribers
            └─ Node-RED: mqtt in (assina casa/#)
                 └─ json (parse do payload)
                      └─ function (extrai valor, ambiente, tipo)
                           └─ switch (roteia por msg.tipo)
                                ├─ temperatura → ui-gauge + ui-chart
                                ├─ umidade     → ui-gauge
                                ├─ movimento   → ui-text
                                └─ luminosidade → ui-gauge
```

### Controle (dashboard → dispositivo)

```
Operador clica no botão do dashboard
  └─ ui-button emite msg.payload = {comando, ambiente}
       └─ function (monta tópico e payload do comando)
            └─ mqtt out (publica em casa/{ambiente}/luz/cmd)
                 └─ Mosquitto entrega ao dispositivo subscriber
                      └─ Dispositivo executa o comando
```

---

## Detalhamento do fluxo Node-RED

### Node: `mqtt in`

- **Tópico:** `casa/#` — wildcard `#` captura todos os subtópicos
- **QoS:** 1
- **Saída:** `msg.payload` como string UTF-8, `msg.topic` com o tópico completo

### Node: `json`

Converte `msg.payload` de string para objeto JavaScript. Necessário porque o MQTT transporta apenas bytes — o Node-RED recebe o JSON como texto e este node faz o parse.

### Node: `function` — Extrai campos

```javascript
const dados = msg.payload;
const partes = msg.topic.split('/');

msg.ambiente = partes[1] || 'desconhecido';
msg.tipo     = partes[2] || 'desconhecido';
msg.payload  = dados.valor ?? dados;

return msg;
```

Responsabilidades:
- Extrai `ambiente` e `tipo` do tópico MQTT, evitando dependência do payload
- Normaliza `msg.payload` para o valor numérico puro, que é o formato esperado pelos nodes de dashboard (`ui-gauge` espera um número em `msg.payload`)
- Usa `?? dados` como fallback para caso o payload não tenha campo `valor`

### Node: `switch` — Roteia por tipo

Usa `msg.tipo` como propriedade de roteamento. Cada saída corresponde a um tipo de sensor e alimenta os widgets específicos. O roteamento no switch — e não no function — mantém a separação de responsabilidades: o function apenas transforma dados, o switch decide o destino.

### Node: `function` — Monta comando

```javascript
const cmd = msg.payload;
msg.topic   = `casa/${cmd.ambiente}/luz/cmd`;
msg.payload = JSON.stringify({
  comando:   cmd.comando,
  timestamp: new Date().toISOString()
});
return msg;
```

Constrói dinamicamente o tópico de destino a partir do ambiente, permitindo reutilizar o mesmo node para múltiplos ambientes futuramente.

---

## Simulador de dispositivos

O simulador implementa um **random walk** para cada sensor: a cada ciclo, o valor varia em até ±5% do range total do sensor em relação ao valor anterior. Isso produz séries temporais contínuas e realistas, sem saltos bruscos.

```javascript
const variacao = (d.max - d.min) * 0.05;
const novo = Math.min(d.max, Math.max(d.min,
  anterior + (Math.random() * 2 - 1) * variacao
));
```

O sensor de movimento usa `Math.round()` para produzir apenas 0 ou 1, simulando um sensor binário PIR.

O simulador também assina `casa/+/+/cmd` para receber comandos vindos do Node-RED, simulando a resposta do atuador.

---

## Dashboard

O dashboard é organizado em dois grupos na mesma página:

### Grupo: Sensores

| Widget | Tipo | Dados |
|---|---|---|
| Temperatura | `ui-gauge` (half, needle) | `casa/sala/temperatura` |
| Histórico temperatura | `ui-chart` (line, time axis) | `casa/sala/temperatura` |
| Umidade | `ui-gauge` (half, needle) | `casa/sala/umidade` |
| Movimento | `ui-text` | `casa/cozinha/movimento` |
| Luminosidade | `ui-gauge` (half, needle) | `casa/garagem/luminosidade` |

### Grupo: Controle

| Widget | Tipo | Ação |
|---|---|---|
| Ligar Luz Sala | `ui-button` | Publica `ON` em `casa/sala/luz/cmd` |
| Desligar Luz Sala | `ui-button` | Publica `OFF` em `casa/sala/luz/cmd` |

### Segmentação de cor dos gauges

Os gauges usam três segmentos de cor para comunicar o estado visualmente:

- **Temperatura:** azul (frio) → verde (ideal) → vermelho (quente)
- **Umidade:** vermelho (seco) → verde (ideal) → azul (úmido)
- **Luminosidade:** cinza escuro (escuro) → âmbar (penumbra) → amarelo (claro)

---

## Configuração do broker

O Mosquitto roda com configuração mínima intencional para este ambiente de desenvolvimento:

```conf
allow_anonymous true
```

As demais configurações (`persistence`, `log_dest`, `pid_file`) são herdadas do arquivo principal `/etc/mosquitto/mosquitto.conf`.

**Atenção:** `allow_anonymous true` é adequado apenas para desenvolvimento local. Em produção, deve-se configurar autenticação via `password_file` e, idealmente, TLS com certificados.

---

## Limitações e melhorias futuras

### Autenticação MQTT

O broker atual aceita conexões anônimas. Para produção, implementar:

```conf
allow_anonymous false
password_file /etc/mosquitto/passwd
```

### Persistência de dados

Os dados exibidos no dashboard são apenas em memória — reiniciar o Node-RED apaga o histórico. Uma melhoria seria adicionar um node `influxdb out` para persistir as leituras e um `influxdb in` para carregar o histórico ao iniciar.

### Múltiplos ambientes

O fluxo atual monitora sensores fixos. Uma evolução seria tornar o fluxo dinâmico, criando widgets automaticamente para cada combinação `{ambiente}/{tipo}` detectada nos tópicos recebidos.

### Alertas

Adicionar um node `switch` com threshold (ex: temperatura > 35°C) conectado a um `ui-notification` para alertas visuais no dashboard, e opcionalmente a um node `email` ou `telegram` para notificações externas.

### TLS

Para deploy em rede real, configurar Mosquitto com certificados TLS e atualizar as configurações de broker no Node-RED para usar a porta 8883 com `usetls: true`.