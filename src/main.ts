import './styles/base.css';
import './styles/layout.css';
import './styles/components.css';
import './styles/pages.css';
import './styles/home.css';
import './styles/whoop.css';
import './styles/home-desk.css';
import { DashboardApp } from './app';
import { prefetchRoute } from './pages/loadPage';

prefetchRoute('home');

const root = document.getElementById('app');
if (!root) throw new Error('Missing #app root');

void new DashboardApp(root).start();
