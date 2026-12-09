import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PharmacyMap } from './pharmacy-map';

describe('PharmacyMap', () => {
  let component: PharmacyMap;
  let fixture: ComponentFixture<PharmacyMap>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PharmacyMap],
    }).compileComponents();

    fixture = TestBed.createComponent(PharmacyMap);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
