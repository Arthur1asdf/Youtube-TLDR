import { defineConfig } from 'wxt';
const key =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAw5LTafgZzdZAgnMJYiONaStk9+C8xW1NOtSasPLj7mXQARsy5zsZzgtVzTfxnCcfPNdKaGUzqvobCtHq+E1PzFhTJVQJ5Me0OEEkSw816IG0lzRYhCB/CJ0a3rhLA+2Qnz4owAZMHhIALtSpDR+p5m/ODTtaf6bY6SezgAwnSpDRZ9LKb1dZL9oFdUfR9VYvGJ5UAsG8JSatZp3ubYAHxqA27VuyUNxtNqmxPAjl9XznP1H1uqxeJV7BiJ76x3sTTmlyMZ3rukztkJRqptgp2Fv1ZEGYTtWn7llNNTNC3xoXklM9ODw6YF2NSmEU1DcU179Zekuj9MyQI2cRpl3hqQIDAQAB';
export default defineConfig({
  manifest: ({ browser }) => ({
    name: 'YouTube TLDR',
    description: 'Direct answers and timestamped reasons on YouTube Home, using your own AI.',
    permissions: ['storage', 'nativeMessaging'],
    host_permissions: ['https://www.youtube.com/*'],
    icons: { 16: 'icon/16.png', 32: 'icon/32.png', 48: 'icon/48.png', 128: 'icon/128.png' },
    ...(browser === 'chrome'
      ? { key }
      : {
          browser_specific_settings: {
            gecko: {
              id: 'youtube-tldr@local.extension',
              strict_min_version: '140.0',
              data_collection_permissions: { required: ['websiteContent'] },
            },
          },
        }),
  }),
});
