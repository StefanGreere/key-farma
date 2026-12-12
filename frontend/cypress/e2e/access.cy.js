/// <reference types="cypress" />

// T23: accesul la panoul farmacistului si la API-ul de stoc, dupa rol
describe('Accesul dupa rol', () => {
  const api = () => Cypress.expose('API_URL');

  it('vizitatorul e trimis la autentificare si revine in panou dupa login', () => {
    cy.visitAs('/farmacist');
    cy.location('pathname').should('eq', '/login');
    cy.location('search').should('contain', 'returnUrl=%2Ffarmacist');

    cy.credentials('farmacist').then(({ email, password }) => {
      cy.get('#email').type(email);
      cy.get('#password').type(password, { log: false });
    });
    cy.contains('button', 'Intra in cont').click();

    cy.location('pathname').should('eq', '/farmacist');
    cy.contains('h1', 'Panoul farmacistului');
    cy.get('.stock-table, .info').should('exist');
  });

  it('pacientul nu are acces la panoul farmacistului', () => {
    cy.apiLogin('pacient').then((patient) => cy.visitAs('/farmacist', { session: patient }));

    cy.location('pathname').should('eq', '/');
    cy.get('.user-menu').should('contain', '(pacient)').and('not.contain', 'Panou farmacist');
    cy.contains('h1', 'Panoul farmacistului').should('not.exist');
  });

  it('API-ul de stoc refuza vizitatorul, pacientul si farmacistul altei farmacii', () => {
    cy.apiLogin('farmacist').then((pharmacist) => {
      const ownId = pharmacist.user.pharmacy_id;
      const otherId = ownId === 1 ? 2 : 1;
      const body = { items: [{ medication_id: 1, status: 'in_stoc' }] };

      cy.request({ url: `${api()}/pharmacies/${ownId}/stock`, failOnStatusCode: false })
        .its('status')
        .should('eq', 401);

      cy.apiLogin('pacient').then((patient) => {
        cy.request({
          method: 'PUT',
          url: `${api()}/pharmacies/${ownId}/stock`,
          headers: { Authorization: `Bearer ${patient.token}` },
          body,
          failOnStatusCode: false,
        })
          .its('status')
          .should('eq', 403);
      });

      cy.request({
        url: `${api()}/pharmacies/${otherId}/stock`,
        headers: { Authorization: `Bearer ${pharmacist.token}` },
        failOnStatusCode: false,
      }).then(({ status, body: response }) => {
        expect(status).to.eq(403);
        expect(response.error).to.contain('farmaciei la care lucrezi');
      });
    });
  });
});
