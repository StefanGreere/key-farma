/// <reference types="cypress" />

// aceleasi chei ca in AuthService
const TOKEN_KEY = 'keyfarma_token';
const USER_KEY = 'keyfarma_user';

// o medicatie raportata mai recent de atat poate fi refuzata de limita de 15 minute
const COOLDOWN_MS = 16 * 60 * 1000;
// cautari scurte care aduc impreuna o mare parte din catalog
const CATALOG_QUERIES = ['in', 'ol', 'an', 'ar', 'en', 'ex'];

const apiUrl = () => Cypress.expose('API_URL');

// emailul si parola unui cont de test, din cypress.env.json; intoarce {email, password}
Cypress.Commands.add('credentials', (role) => {
  const prefix = role === 'farmacist' ? 'PHARMACIST' : 'PATIENT';
  const keys = [`${prefix}_EMAIL`, `${prefix}_PASSWORD`];
  return cy.env(keys, { log: false }).then((values) => {
    keys.forEach((key) => {
      if (!values[key]) {
        throw new Error(`Lipseste ${key} in cypress.env.json (vezi cypress.env.example.json)`);
      }
    });
    return { email: values[keys[0]], password: values[keys[1]] };
  });
});

// login prin API; intoarce {token, user}
Cypress.Commands.add('apiLogin', (role) => {
  return cy.credentials(role).then((credentials) =>
    cy.request('POST', `${apiUrl()}/auth/login`, credentials).then(({ body }) => {
      expect(body.data.user.role, 'rolul contului de test').to.eq(role);
      return body.data;
    }),
  );
});

// deschide o pagina ca vizitator sau cu o sesiune salvata, cu o locatie simulata
// position: {lat, lon} sau null (utilizatorul refuza locatia)
Cypress.Commands.add('visitAs', (path, { session = null, position = null } = {}) => {
  cy.visit(path, {
    onBeforeLoad(win) {
      if (session) {
        win.localStorage.setItem(TOKEN_KEY, session.token);
        win.localStorage.setItem(USER_KEY, JSON.stringify(session.user));
      }
      cy.stub(win.navigator.geolocation, 'getCurrentPosition').callsFake((onSuccess, onError) => {
        if (position) {
          onSuccess({ coords: { latitude: position.lat, longitude: position.lon, accuracy: 10 } });
        } else {
          onError({ code: 1, message: 'Locatie refuzata in test' });
        }
      });
    },
  });
});

// cauta medicamentul in bara de cautare si il alege dupa id
Cypress.Commands.add('chooseMedication', (medication) => {
  cy.intercept({ method: 'GET', pathname: '/api/medications', query: { q: medication.name } }).as('search');
  cy.get('#medication-search-input').clear().type(medication.name, { delay: 0 });
  cy.wait('@search').then(({ response }) => {
    const index = response.body.data.findIndex((item) => item.id === medication.id);
    expect(index, `${medication.name} in sugestii`).to.be.at.least(0);
    cy.get('[role="option"]').eq(index).click();
  });
});

// alege un medicament pe care farmacistul il poate confirma acum:
// fara raport in ultimele 16 minute si care nu e deja "in stoc" la farmacia lui
Cypress.Commands.add('pickMedicationToReport', (session) => {
  const headers = { Authorization: `Bearer ${session.token}` };
  const pharmacyId = session.user.pharmacy_id;

  return cy.request({ url: `${apiUrl()}/pharmacies/${pharmacyId}/stock`, headers }).then(({ body }) => {
    const busy = new Set(
      body.data
        .filter((row) => row.status === 'in_stoc' || Date.now() - Date.parse(row.last_report_at) < COOLDOWN_MS)
        .map((row) => row.medication.id),
    );
    const pool = new Map();
    const collect = (queries) => {
      if (queries.length === 0) {
        const free = [...pool.values()].find((medication) => !busy.has(medication.id));
        if (!free) {
          throw new Error('Niciun medicament liber pentru raport; incearca din nou peste 15 minute');
        }
        return cy.wrap(free);
      }
      return cy.request(`${apiUrl()}/medications?q=${queries[0]}&limit=25`).then(({ body: search }) => {
        search.data.forEach((medication) => pool.set(medication.id, medication));
        return collect(queries.slice(1));
      });
    };
    return collect(CATALOG_QUERIES);
  });
});
