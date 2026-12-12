/// <reference types="cypress" />

// T23: raportul farmacistului vazut de pacient, apoi cautare, filtre si ruta
// testele ruleaza in ordine: al doilea foloseste stocul confirmat in primul
describe('Stocul pe harta', () => {
  let pharmacist;
  let pharmacy;
  let medication;
  let position;

  before(() => {
    cy.apiLogin('farmacist').then((session) => {
      pharmacist = session;
      expect(session.user.pharmacy_id, 'farmacistul are o farmacie').to.be.a('number');
      cy.request(`${Cypress.expose('API_URL')}/pharmacies/${session.user.pharmacy_id}`).then(({ body }) => {
        pharmacy = body.data;
        // utilizatorul se afla la ~200 m de farmacie, ca ea sa fie prima in lista
        position = { lat: pharmacy.lat + 0.002, lon: pharmacy.lon };
      });
      cy.pickMedicationToReport(session).then((picked) => {
        medication = picked;
        cy.log(`Medicament ales: ${picked.name} (${picked.id})`);
      });
    });
  });

  const pharmacyText = () => pharmacy.address || pharmacy.name;

  it('pacientul vede live confirmarea farmacistului, fara reincarcare', () => {
    cy.apiLogin('pacient').then((patient) => {
      cy.intercept({ method: 'GET', pathname: '/api/pharmacies/nearest' }).as('nearest');
      cy.visitAs('/', { session: patient, position });
    });

    cy.chooseMedication(medication);
    cy.wait('@nearest');
    cy.get('.nearest').should('not.contain', pharmacyText());

    // conexiunea live e activa; lasam serverul sa proceseze abonarea
    cy.get('.live').should('have.class', 'on').and('contain', 'Live');
    cy.wait(1000);

    cy.request({
      method: 'PUT',
      url: `${Cypress.expose('API_URL')}/pharmacies/${pharmacy.id}/stock`,
      headers: { Authorization: `Bearer ${pharmacist.token}` },
      body: { items: [{ medication_id: medication.id, status: 'in_stoc' }] },
    }).then(({ body }) => {
      expect(body.data.skipped, 'randuri nesalvate').to.have.length(0);
      expect(body.data.saved[0].source).to.eq('farmacist');
    });

    // lista se reimprospateaza singura, prin evenimentul stock_update
    cy.contains('.nearest .item', pharmacyText(), { timeout: 15000 })
      .should('contain', 'Confirmat')
      .and('contain', 'confirmat de farmacist');
  });

  it('vizitatorul cauta, filtreaza si cere ruta cea mai rapida', () => {
    cy.intercept({ method: 'GET', pathname: '/api/pharmacies/nearest' }).as('nearest');
    cy.visitAs('/', { position });

    cy.chooseMedication(medication);
    cy.get('.search-panel .selection').should('contain', medication.name);
    cy.wait('@nearest');
    cy.get('.nearest .item').first().should('contain', pharmacyText()).and('contain', 'Confirmat');

    // fara filtrul Confirmat, farmacia dispare din lista; cu el, revine
    cy.contains('.filters .chip', 'Confirmat').click().should('have.attr', 'aria-pressed', 'false');
    cy.wait('@nearest');
    cy.get('.nearest').should('not.contain', pharmacyText());
    cy.contains('.filters .chip', 'Confirmat').click().should('have.attr', 'aria-pressed', 'true');
    cy.wait('@nearest');
    cy.get('.nearest').should('contain', pharmacyText());

    // ruta reala, calculata de serviciul ArcGIS
    cy.contains('button', 'Arata ruta cea mai rapida').click();
    cy.get('.route h2', { timeout: 30000 }).should('contain', 'Ruta cea mai rapida');
    cy.get('.route .summary').should('contain', 'min cu masina').and('contain', 'km');

    cy.contains('button', 'Sterge ruta').click();
    cy.contains('button', 'Arata ruta cea mai rapida').should('be.visible');
  });
});
