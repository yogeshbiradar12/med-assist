import type {
  EmergencyItemCategory,
  PartnerMedicalStore,
  PreviewEquipmentCatalogItem,
  PreviewHospitalLocation,
} from './emf-hopping-types'

// ─── Configurable Fictional Hospital Location ─────────────────────────────────
// Clearly labeled fictional coordinates for development preview only.

export const FICTIONAL_HOSPITAL_LOCATION: PreviewHospitalLocation = {
  name: 'MED ASSIST General Hospital (Fictional Preview)',
  address: '14 Health Park Avenue, Connaught Place, New Delhi (Preview)',
  latitude: 28.6139,
  longitude: 77.209,
  default_search_radius_km: 5,
  expanded_search_radius_km: 12,
  default_response_timeout_seconds: 120,
}

// ─── Fictional Preview Medical Equipment & Supplies Catalog ───────────────────

export const PREVIEW_EQUIPMENT_CATALOG: readonly PreviewEquipmentCatalogItem[] =
  [
    {
      id: 'eq-00000000-0000-0000-0000-000000000001',
      name: 'Compressor Nebulizer Kit',
      category: 'MEDICAL_EQUIPMENT',
      unit: 'unit',
      description:
        'Portable adult/pediatric aerosol nebulizer with mask and tubing (preview catalog).',
      requires_prescription: false,
      is_active: true,
    },
    {
      id: 'eq-00000000-0000-0000-0000-000000000002',
      name: 'Foldable Standard Wheelchair',
      category: 'MEDICAL_EQUIPMENT',
      unit: 'unit',
      description:
        'Lightweight steel-frame foldable patient wheelchair with safety brakes (preview catalog).',
      requires_prescription: false,
      is_active: true,
    },
    {
      id: 'eq-00000000-0000-0000-0000-000000000003',
      name: 'Adjustable Aluminum Crutches (Pair)',
      category: 'MEDICAL_EQUIPMENT',
      unit: 'pair',
      description:
        'Height-adjustable underarm mobility crutches with cushioned grips (preview catalog).',
      requires_prescription: false,
      is_active: true,
    },
    {
      id: 'eq-00000000-0000-0000-0000-000000000004',
      name: 'Digital Blood Glucose Monitor Kit',
      category: 'MEDICAL_EQUIPMENT',
      unit: 'kit',
      description:
        'Glucometer with lancing device and 25 test strips (preview catalog).',
      requires_prescription: false,
      is_active: true,
    },
    {
      id: 'eq-00000000-0000-0000-0000-000000000005',
      name: 'Sterile Wound Dressing Supplies Pack',
      category: 'MEDICAL_SUPPLIES',
      unit: 'pack',
      description:
        'Sterile gauze pads, antiseptic swabs, and hypoallergenic surgical tape (preview catalog).',
      requires_prescription: false,
      is_active: true,
    },
  ]

// ─── Medicine IDs From Existing Mock Pharmacy Seed (011_seed_data.sql) ───────

const MED_AMOXICILLIN = 'c1000000-0000-0000-0000-000000000001'
const MED_IBUPROFEN = 'c1000000-0000-0000-0000-000000000002'
const MED_METFORMIN = 'c1000000-0000-0000-0000-000000000003'
const MED_ATORVASTATIN = 'c1000000-0000-0000-0000-000000000004'
const MED_OMEPRAZOLE = 'c1000000-0000-0000-0000-000000000005'
const MED_ADRENALINE = 'c1000000-0000-0000-0000-000000000006'
const MED_PARACETAMOL = 'c1000000-0000-0000-0000-000000000008'
const MED_CIPROFLOXACIN = 'c1000000-0000-0000-0000-000000000009'

// ─── Fictional Partner Medical Stores Seed Factory ────────────────────────────

export function createInitialPartnerMedicalStores(): Omit<
  PartnerMedicalStore,
  'distance_km'
>[] {
  return [
    {
      // ~0.62 km from hospital (Nearest Store #1)
      id: 'ps-00000000-0000-0000-0000-000000000001',
      name: 'CarePoint 24x7 Medical Store (Preview)',
      address: 'Shop 4, Janpath Market, Near Gate 2 (Fictional)',
      phone: '+91-98100-50001',
      contact_person: 'Anil Sharma',
      latitude: 28.6192,
      longitude: 77.211,
      is_active: true,
      is_open_now: true,
      operating_hours: '24 Hours',
      supported_categories: ['MEDICINE', 'MEDICAL_SUPPLIES'],
      inventory: [
        {
          item_key: MED_PARACETAMOL,
          item_name: 'Paracetamol 500mg',
          category: 'MEDICINE',
          unit: 'tablets',
          available_quantity: 120,
          reserved_quantity: 0,
          unit_price: 2.5,
        },
        {
          item_key: MED_AMOXICILLIN,
          item_name: 'Amoxicillin 500mg',
          category: 'MEDICINE',
          unit: 'capsules',
          available_quantity: 40,
          reserved_quantity: 0,
          unit_price: 8.5,
        },
        {
          item_key: MED_ADRENALINE,
          item_name: 'Adrenaline 1mg/mL',
          category: 'MEDICINE',
          unit: 'vials',
          available_quantity: 2, // Deliberately low so insufficient-stock hopping to Store #2 is easy to demonstrate!
          reserved_quantity: 0,
          unit_price: 52,
        },
        {
          item_key: MED_CIPROFLOXACIN,
          item_name: 'Ciprofloxacin 500mg',
          category: 'MEDICINE',
          unit: 'tablets',
          available_quantity: 30,
          reserved_quantity: 0,
          unit_price: 9,
        },
        {
          item_key: 'eq-00000000-0000-0000-0000-000000000005',
          item_name: 'Sterile Wound Dressing Supplies Pack',
          category: 'MEDICAL_SUPPLIES',
          unit: 'pack',
          available_quantity: 15,
          reserved_quantity: 0,
          unit_price: 180,
        },
      ],
    },
    {
      // ~1.48 km from hospital (Store #2)
      id: 'ps-00000000-0000-0000-0000-000000000002',
      name: 'Lifeline Medicos & Surgicals (Preview)',
      address: 'B-12, Barakhamba Road Plaza (Fictional)',
      phone: '+91-98100-50002',
      contact_person: 'Meena Verma',
      latitude: 28.6258,
      longitude: 77.216,
      is_active: true,
      is_open_now: true,
      operating_hours: '07:00 – 23:00 IST',
      supported_categories: [
        'MEDICINE',
        'MEDICAL_EQUIPMENT',
        'MEDICAL_SUPPLIES',
      ],
      inventory: [
        {
          item_key: MED_ADRENALINE,
          item_name: 'Adrenaline 1mg/mL',
          category: 'MEDICINE',
          unit: 'vials',
          available_quantity: 18,
          reserved_quantity: 0,
          unit_price: 50,
        },
        {
          item_key: MED_CIPROFLOXACIN,
          item_name: 'Ciprofloxacin 500mg',
          category: 'MEDICINE',
          unit: 'tablets',
          available_quantity: 60,
          reserved_quantity: 0,
          unit_price: 8.5,
        },
        {
          item_key: MED_IBUPROFEN,
          item_name: 'Ibuprofen 400mg',
          category: 'MEDICINE',
          unit: 'tablets',
          available_quantity: 90,
          reserved_quantity: 0,
          unit_price: 4,
        },
        {
          item_key: MED_ATORVASTATIN,
          item_name: 'Atorvastatin 20mg',
          category: 'MEDICINE',
          unit: 'tablets',
          available_quantity: 80,
          reserved_quantity: 0,
          unit_price: 11,
        },
        {
          item_key: 'eq-00000000-0000-0000-0000-000000000001',
          item_name: 'Compressor Nebulizer Kit',
          category: 'MEDICAL_EQUIPMENT',
          unit: 'unit',
          available_quantity: 5,
          reserved_quantity: 0,
          unit_price: 1850,
        },
        {
          item_key: 'eq-00000000-0000-0000-0000-000000000004',
          item_name: 'Digital Blood Glucose Monitor Kit',
          category: 'MEDICAL_EQUIPMENT',
          unit: 'kit',
          available_quantity: 8,
          reserved_quantity: 0,
          unit_price: 1250,
        },
        {
          item_key: 'eq-00000000-0000-0000-0000-000000000005',
          item_name: 'Sterile Wound Dressing Supplies Pack',
          category: 'MEDICAL_SUPPLIES',
          unit: 'pack',
          available_quantity: 20,
          reserved_quantity: 0,
          unit_price: 175,
        },
      ],
    },
    {
      // ~2.75 km from hospital (Store #3)
      id: 'ps-00000000-0000-0000-0000-000000000003',
      name: 'MedPlus Central Care Hub (Preview)',
      address: '42 Karol Bagh Link Road (Fictional)',
      phone: '+91-98100-50003',
      contact_person: 'Suresh Nair',
      latitude: 28.634,
      longitude: 77.1925,
      is_active: true,
      is_open_now: true,
      operating_hours: '24 Hours',
      supported_categories: [
        'MEDICINE',
        'MEDICAL_EQUIPMENT',
        'MEDICAL_SUPPLIES',
      ],
      inventory: [
        {
          item_key: MED_ADRENALINE,
          item_name: 'Adrenaline 1mg/mL',
          category: 'MEDICINE',
          unit: 'vials',
          available_quantity: 24,
          reserved_quantity: 0,
          unit_price: 49,
        },
        {
          item_key: MED_METFORMIN,
          item_name: 'Metformin 500mg',
          category: 'MEDICINE',
          unit: 'tablets',
          available_quantity: 200,
          reserved_quantity: 0,
          unit_price: 3.5,
        },
        {
          item_key: MED_OMEPRAZOLE,
          item_name: 'Omeprazole 20mg',
          category: 'MEDICINE',
          unit: 'capsules',
          available_quantity: 90,
          reserved_quantity: 0,
          unit_price: 6,
        },
        {
          item_key: 'eq-00000000-0000-0000-0000-000000000002',
          item_name: 'Foldable Standard Wheelchair',
          category: 'MEDICAL_EQUIPMENT',
          unit: 'unit',
          available_quantity: 3,
          reserved_quantity: 0,
          unit_price: 6500,
        },
        {
          item_key: 'eq-00000000-0000-0000-0000-000000000003',
          item_name: 'Adjustable Aluminum Crutches (Pair)',
          category: 'MEDICAL_EQUIPMENT',
          unit: 'pair',
          available_quantity: 6,
          reserved_quantity: 0,
          unit_price: 1100,
        },
      ],
    },
    {
      // ~4.30 km from hospital (Store #4 — inside default 5 km radius)
      id: 'ps-00000000-0000-0000-0000-000000000004',
      name: 'Apollo Neighbour Pharmacy & Rehab (Preview)',
      address: '88 Patel Nagar Main Market (Fictional)',
      phone: '+91-98100-50004',
      contact_person: 'Priya Menon',
      latitude: 28.647,
      longitude: 77.185,
      is_active: true,
      is_open_now: true,
      operating_hours: '08:00 – 22:00 IST',
      supported_categories: [
        'MEDICINE',
        'MEDICAL_EQUIPMENT',
        'MEDICAL_SUPPLIES',
      ],
      inventory: [
        {
          item_key: MED_ADRENALINE,
          item_name: 'Adrenaline 1mg/mL',
          category: 'MEDICINE',
          unit: 'vials',
          available_quantity: 12,
          reserved_quantity: 0,
          unit_price: 51,
        },
        {
          item_key: MED_CIPROFLOXACIN,
          item_name: 'Ciprofloxacin 500mg',
          category: 'MEDICINE',
          unit: 'tablets',
          available_quantity: 45,
          reserved_quantity: 0,
          unit_price: 8.8,
        },
        {
          item_key: 'eq-00000000-0000-0000-0000-000000000001',
          item_name: 'Compressor Nebulizer Kit',
          category: 'MEDICAL_EQUIPMENT',
          unit: 'unit',
          available_quantity: 4,
          reserved_quantity: 0,
          unit_price: 1890,
        },
        {
          item_key: 'eq-00000000-0000-0000-0000-000000000002',
          item_name: 'Foldable Standard Wheelchair',
          category: 'MEDICAL_EQUIPMENT',
          unit: 'unit',
          available_quantity: 2,
          reserved_quantity: 0,
          unit_price: 6400,
        },
      ],
    },
    {
      // ~8.15 km from hospital (Store #5 — outside default 5 km, reachable via expanded 12 km radius!)
      id: 'ps-00000000-0000-0000-0000-000000000005',
      name: 'Metro Specialty Pharma & Mobility (Preview)',
      address: '19 South Extension Part II (Fictional)',
      phone: '+91-98100-50005',
      contact_person: 'Rajiv Malhotra',
      latitude: 28.5675,
      longitude: 77.221,
      is_active: true,
      is_open_now: true,
      operating_hours: '24 Hours',
      supported_categories: [
        'MEDICINE',
        'MEDICAL_EQUIPMENT',
        'MEDICAL_SUPPLIES',
      ],
      inventory: [
        {
          item_key: MED_ADRENALINE,
          item_name: 'Adrenaline 1mg/mL',
          category: 'MEDICINE',
          unit: 'vials',
          available_quantity: 30,
          reserved_quantity: 0,
          unit_price: 48,
        },
        {
          item_key: MED_CIPROFLOXACIN,
          item_name: 'Ciprofloxacin 500mg',
          category: 'MEDICINE',
          unit: 'tablets',
          available_quantity: 100,
          reserved_quantity: 0,
          unit_price: 8,
        },
        {
          item_key: 'eq-00000000-0000-0000-0000-000000000002',
          item_name: 'Foldable Standard Wheelchair',
          category: 'MEDICAL_EQUIPMENT',
          unit: 'unit',
          available_quantity: 5,
          reserved_quantity: 0,
          unit_price: 6200,
        },
        {
          item_key: 'eq-00000000-0000-0000-0000-000000000003',
          item_name: 'Adjustable Aluminum Crutches (Pair)',
          category: 'MEDICAL_EQUIPMENT',
          unit: 'pair',
          available_quantity: 10,
          reserved_quantity: 0,
          unit_price: 1050,
        },
      ],
    },
    {
      // Inactive store (excluded from eligible routing)
      id: 'ps-00000000-0000-0000-0000-000000000006',
      name: 'Old Town Inactive Chemist (Preview)',
      address: '9 Chandni Chowk Lane (Fictional)',
      phone: '+91-98100-50006',
      contact_person: 'Vikram Joshi',
      latitude: 28.615,
      longitude: 77.21,
      is_active: false,
      is_open_now: false,
      operating_hours: 'Closed / Suspended',
      supported_categories: ['MEDICINE'],
      inventory: [
        {
          item_key: MED_ADRENALINE,
          item_name: 'Adrenaline 1mg/mL',
          category: 'MEDICINE',
          unit: 'vials',
          available_quantity: 50,
          reserved_quantity: 0,
          unit_price: 45,
        },
      ],
    },
  ]
}

export function getPreviewEquipmentCatalogItem(
  itemKey: string
): PreviewEquipmentCatalogItem | null {
  return (
    PREVIEW_EQUIPMENT_CATALOG.find(
      (item) => item.id === itemKey && item.is_active
    ) ?? null
  )
}

export function isNonMedicineCategory(
  category: EmergencyItemCategory
): boolean {
  return category === 'MEDICAL_EQUIPMENT' || category === 'MEDICAL_SUPPLIES'
}
