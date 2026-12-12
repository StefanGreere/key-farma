// medicamentul, asa cum il intoarce GET /api/medications
export interface Medication {
    id: number;
    name: string;
    dci: string;
    form: string | null;
    strength: string | null;
    rx_required: boolean;
}

// textul afisat: Nurofen 200 mg, comprimate filmate
export function medicationLabel(medication: Medication): string {
    const title = medication.strength ? `${medication.name} ${medication.strength}` : medication.name;
    return medication.form ? `${title}, ${medication.form}` : title;
}