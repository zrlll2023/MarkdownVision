import React from 'react';
import ReactDOM from 'react-dom/client';
import 'katex/dist/katex.min.css';
import './styles.css';
import { initModules } from './modules';
import { installGlobalErrorLogging } from './utils/appLogger';
import { App } from './App';

// 安装全局异常日志捕获，并装配默认核心模块所需的拓展模块（DLC）
installGlobalErrorLogging();
initModules();

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
