import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import legacy from '@vitejs/plugin-legacy';
const proxy={'/api':'http://127.0.0.1:8000','/uploads':'http://127.0.0.1:8000'};
const allowedHosts=['.trycloudflare.com'];
export default defineConfig({plugins:[react(), legacy({targets:['chrome >= 64','edge >= 79','firefox >= 60','safari >= 11','ios_saf >= 11']})],server:{host:true,allowedHosts,proxy},preview:{host:true,port:3002,strictPort:true,allowedHosts,proxy}});
