import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FreshnessFilter } from './freshness-filter';

describe('FreshnessFilter', () => {
    let fixture: ComponentFixture<FreshnessFilter>;

    const buttons = (): HTMLButtonElement[] =>
        Array.from(fixture.nativeElement.querySelectorAll('button'));

    beforeEach(async () => {
        await TestBed.configureTestingModule({ imports: [FreshnessFilter] }).compileComponents();
        fixture = TestBed.createComponent(FreshnessFilter);
        fixture.componentRef.setInput('selected', ['confirmat', 'recent', 'incert']);
        await fixture.whenStable();
    });

    it('afiseaza cele 3 filtre, toate active', () => {
        expect(buttons().map((button) => button.getAttribute('aria-pressed'))).toEqual(['true', 'true', 'true']);
    });

    it('opreste si reporneste un filtru, pastrand ordinea', async () => {
        buttons()[0].click();
        await fixture.whenStable();
        expect(fixture.componentInstance.selected()).toEqual(['recent', 'incert']);

        buttons()[0].click();
        await fixture.whenStable();
        expect(fixture.componentInstance.selected()).toEqual(['confirmat', 'recent', 'incert']);
    });

    it('nu permite oprirea ultimului filtru activ', async () => {
        fixture.componentRef.setInput('selected', ['recent']);
        await fixture.whenStable();

        expect(buttons()[1].disabled).toBe(true);
        buttons()[1].click();
        await fixture.whenStable();
        expect(fixture.componentInstance.selected()).toEqual(['recent']);
    });
});