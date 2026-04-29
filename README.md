# 🏠 IoT Casa — Integração MQTT com Node-RED

Sistema de monitoramento e controle residencial usando MQTT, Eclipse Mosquitto e Node-RED com FlowFuse Dashboard. Desenvolvido como solução para o desafio de integração IoT com orquestração visual.

---

## 📋 Sumário

- [Visão geral](#visão-geral)
- [Arquitetura](#arquitetura)
- [Pré-requisitos](#pré-requisitos)
- [Instalação](#instalação)
- [Execução](#execução)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Tópicos MQTT](#tópicos-mqtt)
- [Dashboard](#dashboard)
- [Entrega](#entrega)

---

## Visão geral

O projeto implementa uma **camada de orquestração, visualização e controle** sobre uma infraestrutura MQTT existente. Dispositivos simulados (representando sensores ESP32) publicam dados de temperatura, umidade, movimento e luminosidade. O Node-RED consome esses dados, os processa e os exibe em um dashboard em tempo real. O operador pode enviar comandos de controle (ligar/desligar luz) diretamente pelo dashboard.

---

## Arquitetura

```
[Dispositivos Simulados (Node.js)]
         |
         | MQTT publish — QoS 1 — retain
         ▼
[Eclipse Mosquitto Broker — localhost:1883]
         |
         | MQTT subscribe — tópico casa/#
         ▼
[Node-RED — localhost:1880]
    |          |           |
    ▼          ▼           ▼
[Processar] [Rotear]  [Dashboard /ui]
                           |
                    [Gauges + Charts]
                           |
                    [Botões de controle]
                           |
                           | MQTT publish — comandos
                           ▼
              [Broker → Dispositivos]
```

Para detalhes completos da arquitetura, decisões de design e organização dos tópicos, veja [`docs/arquitetura.md`](docs/arquitetura.md).

---

## Pré-requisitos

| Ferramenta | Versão mínima | Verificação |
|---|---|---|
| Node.js | 18.x | `node --version` |
| npm | 9.x | `npm --version` |
| Mosquitto | 2.x | `mosquitto -v` |
| Node-RED | 3.x | `node-red --version` |

### Instalando o Mosquitto

```bash
# Ubuntu/Debian
sudo apt update && sudo apt install mosquitto mosquitto-clients

# macOS
brew install mosquitto
```

### Instalando o Node-RED

```bash
npm install -g --unsafe-perm node-red
```

---

## Instalação

### 1. Clone o repositório

```bash
git clone https://github.com/seu-usuario/mqtt-nodered-challenge.git
cd mqtt-nodered-challenge
```

### 2. Configure o Mosquitto

```bash
# Permite conexões anônimas (necessário para o simulador e o Node-RED)
echo "allow_anonymous true" | sudo tee /etc/mosquitto/conf.d/custom.conf

# Reinicia o serviço
sudo systemctl restart mosquitto

# Confirma que está rodando
sudo systemctl status mosquitto
```

Teste a conectividade:

```bash
# Terminal 1 — escuta todos os tópicos
mosquitto_sub -h localhost -t "casa/#" -v

# Terminal 2 — publica mensagem de teste
mosquitto_pub -h localhost -t "casa/teste" -m '{"valor": 1}'
```

Se o Terminal 1 exibir a mensagem, o broker está funcionando.

### 3. Instale as dependências do simulador

```bash
cd simulator
npm install
cd ..
```

### 4. Instale o dashboard no Node-RED

```bash
cd ~/.node-red
npm install @flowfuse/node-red-dashboard
```

---

## Execução

Você precisará de **três terminais** rodando simultaneamente.

### Terminal 1 — Broker Mosquitto

```bash
sudo systemctl start mosquitto

# Acompanhar logs em tempo real (opcional)
sudo journalctl -fu mosquitto
```

### Terminal 2 — Simulador de dispositivos

```bash
cd simulator
node index.js
```

Saída esperada:

```
[simulador] conectado ao broker
[pub] casa/sala/temperatura → {"topico":"casa/sala/temperatura","tipo":"temperatura","valor":24.53,"unidade":"°C","timestamp":"2026-04-28T20:00:00.000Z"}
[pub] casa/sala/umidade → ...
[pub] casa/quarto/temperatura → ...
[pub] casa/cozinha/movimento → ...
[pub] casa/garagem/luminosidade → ...
```

### Terminal 3 — Node-RED

```bash
node-red
```

Aguarde a mensagem:

```
Server now running at http://127.0.0.1:1880/
```

### Importando o fluxo

1. Acesse **http://localhost:1880**
2. Menu **☰ → Import**
3. Selecione o arquivo `flows/flows.json`
4. Clique em **Import**
5. Clique em **Implementar** (Deploy)

### Acessando o dashboard

```
http://localhost:1880/ui
```

---

## Estrutura do projeto

```
mqtt-nodered-challenge/
│
├── README.md                  ← este arquivo
│
├── mosquitto/
│   └── mosquitto.conf         ← configuração do broker
│
├── simulator/
│   ├── package.json
│   └── index.js               ← simulador de dispositivos IoT
│
├── flows/
│   └── flows.json             ← fluxo Node-RED exportado
│
└── docs/
    └── arquitetura.md         ← decisões de arquitetura detalhadas
```

---

## Tópicos MQTT

Os tópicos seguem o padrão `casa/{ambiente}/{sensor}`, organizados por localização física e tipo de dado.

### Publicação (dispositivos → broker)

| Tópico | Tipo | Unidade | Intervalo |
|---|---|---|---|
| `casa/sala/temperatura` | float | °C | 3s |
| `casa/sala/umidade` | float | % | 3s |
| `casa/quarto/temperatura` | float | °C | 3s |
| `casa/cozinha/movimento` | int (0/1) | bool | 3s |
| `casa/garagem/luminosidade` | float | lux | 3s |

### Payload (JSON)

```json
{
  "topico": "casa/sala/temperatura",
  "tipo": "temperatura",
  "valor": 24.53,
  "unidade": "°C",
  "timestamp": "2026-04-28T20:00:00.000Z"
}
```

### Comandos (Node-RED → dispositivos)

| Tópico | Payload exemplo |
|---|---|
| `casa/sala/luz/cmd` | `{"comando":"ON","timestamp":"..."}` |
| `casa/sala/luz/cmd` | `{"comando":"OFF","timestamp":"..."}` |

---

## Dashboard

O dashboard está disponível em **http://localhost:1880/ui** e exibe:

- **Gauge de temperatura** — sala e quarto, escala 0–50 °C com zonas de cor
- **Gráfico de linha** — histórico de temperatura com janela de 1 hora
- **Gauge de umidade** — escala 0–100% com zonas seco/ideal/úmido
- **Indicador de movimento** — estado atual da cozinha
- **Gauge de luminosidade** — escala 0–1000 lux
- **Botões de controle** — ligar/desligar luz da sala via MQTT

---

## Entrega

Este repositório atende aos requisitos do desafio:

| Requisito | Implementação |
|---|---|
| Fluxo funcional no Node-RED | `flows/flows.json` |
| Explicação da arquitetura | `docs/arquitetura.md` |
| Dados chegando + controle enviado | Simulador + botões no dashboard |
| Dados exibidos visualmente | Dashboard em `/ui`