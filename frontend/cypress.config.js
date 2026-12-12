// configurarea testelor end-to-end (T23)
// cer pornite: ng serve (port 4200) si Flask (port 5000)
const { defineConfig } = require('cypress');

module.exports = defineConfig({
  e2e: {
    baseUrl: 'http://localhost:4200',
    specPattern: 'cypress/e2e/**/*.cy.js',
    supportFile: 'cypress/support/e2e.js',
    viewportWidth: 1280,
    viewportHeight: 800,
    defaultCommandTimeout: 10000,
    video: false,
  },
  // valori publice, citite in teste cu Cypress.expose()
  // conturile de test (sensibile) se pun in cypress.env.json, necomis, si se citesc cu cy.env()
  expose: {
    API_URL: 'http://localhost:5000/api',
  },
});
