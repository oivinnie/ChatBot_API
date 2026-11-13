module.exports = {
  apps: [
    {
      name: 'dksoft-chatbot',
      script: './server.js',
      instances: 1, // Single instance: Baileys maintains stateful WebSockets in memory
      exec_mode: 'fork',
      node_args: '--max-old-space-size=8192',
      max_memory_restart: '12G',
      autorestart: true,
      watch: false,
      restart_delay: 5000,
      env: {
        NODE_ENV: 'production'
      }
    }
  ]
};
