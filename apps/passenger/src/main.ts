import { bootstrapOpenIfe } from '../../../packages/ui/src/bootstrap';
import { appConfig } from './app/app.config';
import { App } from './app/app';

void bootstrapOpenIfe(App, 'passenger', appConfig);
