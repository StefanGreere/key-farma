import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PharmacistPanel } from './pharmacist-panel';

describe('PharmacistPanel', () => {
  let component: PharmacistPanel;
  let fixture: ComponentFixture<PharmacistPanel>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PharmacistPanel],
    }).compileComponents();

    fixture = TestBed.createComponent(PharmacistPanel);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
