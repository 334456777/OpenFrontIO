// pm2 process for the self-hosted game server. Started by deploy.sh with
//   pm2 startOrReload ecosystem.config.cjs && pm2 save
module.exports = {
  apps: [
    {
      name: "openfrontio",
      cwd: __dirname,
      script: "./run.sh",
      interpreter: "bash",
      autorestart: true,
      restart_delay: 3000,
      max_restarts: 50,
      kill_timeout: 10000,
      out_file: "./logs/out.log",
      error_file: "./logs/err.log",
      merge_logs: true,
      time: true,
    },
  ],
};
