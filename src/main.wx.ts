import { ButterflyChessApp } from './App';
import { WeChatAdapter } from './platform/WeChatAdapter';

const adapter = new WeChatAdapter();
const app = new ButterflyChessApp(adapter);
app.start();
