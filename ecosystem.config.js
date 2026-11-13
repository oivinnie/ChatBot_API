module.exports = {
  apps: [
    {
      name: 'dksoft-chatbot',
      script: './server.js',
      instances: 1, // Single instance: Baileys maintains stateful WebSockets in memory
      exec_mode: 'fork',
      node_args: '--max-old-space-size=8192',
      max_memory_restart: '12G',
      cron_restart: '30 3 * * *', // Reinicia diariamente às 03:30 da madrugada
      autorestart: true,
      watch: false,
      restart_delay: 5000,
      kill_timeout: 5000,
      env: {
        NODE_ENV: 'production'
      }
    }
  ]
};
