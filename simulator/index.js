const mqtt = require('mqtt')

const client = mqtt.connect('mqtt://localhost:1883', {
    clientId: 'simulador_' + Math.random().toString(16).slice(2, 8),
    clean: true,
})

// Definição dos dispositivos simulados
const dispositivos = [
    {
        topico: 'casa/sala/temperatura',
        tipo: 'temperatura',
        min: 18, max: 32, unidade: '°C',
    },
    {
        topico: 'casa/sala/umidade',
        tipo: 'umidade',
        min: 40, max: 80, unidade: '%',
    },
    {
        topico: 'casa/quarto/temperatura',
        tipo: 'temperatura',
        min: 16, max: 28, unidade: '°C',
    },
    {
        topico: 'casa/cozinha/movimento',
        tipo: 'movimento',
        min: 0, max: 1, unidade: 'bool',
    },
    {
        topico: 'casa/garagem/luminosidade',
        tipo: 'luminosidade',
        min: 0, max: 1000, unidade: 'lux',
    },
]

// Gera valor aleatório com pequena variação (simula sensor real)
const estado = {}
function gerarValor(d) {
    const anterior = estado[d.topico] ?? (d.min + d.max) / 2
    const variacao = (d.max - d.min) * 0.05
    const novo = Math.min(d.max, Math.max(d.min,
        anterior + (Math.random() * 2 - 1) * variacao
    ))
    estado[d.topico] = novo
    return d.tipo === 'movimento' ? Math.round(novo) : +novo.toFixed(2)
}

client.on('connect', () => {
    console.log('[simulador] conectado ao broker')

    // Publica dados a cada 3 segundos
    setInterval(() => {
        dispositivos.forEach(d => {
            const payload = JSON.stringify({
                topico: d.topico,
                tipo: d.tipo,
                valor: gerarValor(d),
                unidade: d.unidade,
                timestamp: new Date().toISOString(),
            })
            
            client.publish(d.topico, payload, { qos: 1, retain: true })
            console.log(`[pub] ${d.topico} → ${payload}`)
        })
        console.log("------------------------------------------------------------------------------------------------------------------------------------------------------------")
    }, 3000)


    // Escuta comandos vindos do Node-RED
    client.subscribe('casa/+/+/cmd', (err) => {
        if (!err) console.log('[simulador] inscrito em casa/+/+/cmd')
        console.log("------------------------------------------------------------------------------------------------------------------------------------------------------------")
    })
})

client.on('message', (topico, mensagem) => {
    console.log(`[cmd recebido] ${topico}: ${mensagem.toString()}`)
    console.log("------------------------------------------------------------------------------------------------------------------------------------------------------------")
})

client.on('error', (err) => {
    console.error('[erro mqtt]', err.message)
})

client.on('disconnect', () => {
    console.log('[simulador] desconectado')
})