import { createApp } from 'vue';
import App from './App.vue';
import './styles/app.css';
import { startDiagnostics } from './shared/diagnostics';
import { importWardFromUrl } from './ward/wards';

startDiagnostics(__APP_VERSION__);
// The ward link's ?w= (the address is left as it is, so Add to Home Screen keeps it).
importWardFromUrl();
createApp(App).mount('#app');
