import { bootstrapApplication } from '@angular/platform-browser';
import esriConfig from '@arcgis/core/config.js';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { environment } from './environments/environment';

// cheia api arcgis
esriConfig.apiKey = environment.arcgisApiKey;

bootstrapApplication(App, appConfig)
  .catch((err) => console.error(err));