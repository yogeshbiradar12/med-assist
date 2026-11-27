-- =============================================================================
-- Migration 001: Enumerations
-- MED ASSIST — Hospital Process Automation & Emergency Medicine Finder
-- Run this FIRST in Supabase SQL Editor
-- =============================================================================

-- ─── Role enum ───────────────────────────────────────────────────────────────
CREATE TYPE public.user_role AS ENUM (
  'ADMIN',
  'DOCTOR',
  'NURSE',
  'RECEPTIONIST',
  'PHARMACIST',
  'LAB_STAFF',
  'BILLING_STAFF',
  'PATIENT'
);

-- ─── Clinical enums ───────────────────────────────────────────────────────────
CREATE TYPE public.gender AS ENUM ('MALE', 'FEMALE', 'OTHER');

CREATE TYPE public.appointment_status AS ENUM (
  'SCHEDULED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW'
);

CREATE TYPE public.bed_status AS ENUM (
  'AVAILABLE', 'OCCUPIED', 'MAINTENANCE', 'RESERVED'
);

CREATE TYPE public.admission_status AS ENUM (
  'ADMITTED', 'DISCHARGED', 'TRANSFERRED'
);

CREATE TYPE public.encounter_type AS ENUM (
  'OUTPATIENT', 'INPATIENT', 'EMERGENCY', 'TELEMEDICINE'
);

CREATE TYPE public.encounter_status AS ENUM (
  'OPEN', 'COMPLETED', 'CANCELLED'
);

CREATE TYPE public.prescription_status AS ENUM (
  'PENDING', 'DISPENSED', 'CANCELLED'
);

-- ─── Pharmacy / Inventory enums ───────────────────────────────────────────────
CREATE TYPE public.stock_transaction_type AS ENUM (
  'IN', 'OUT', 'ADJUSTMENT', 'RETURN', 'EXPIRED'
);

-- ─── Lab enums ────────────────────────────────────────────────────────────────
CREATE TYPE public.lab_order_status AS ENUM (
  'PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'
);

CREATE TYPE public.lab_result_status AS ENUM (
  'NORMAL', 'ABNORMAL', 'CRITICAL'
);

-- ─── Emergency enums ─────────────────────────────────────────────────────────
CREATE TYPE public.emergency_request_status AS ENUM (
  'PENDING', 'ACCEPTED', 'PARTIALLY_FULFILLED', 'FULFILLED', 'REJECTED', 'CANCELLED'
);

CREATE TYPE public.emergency_priority AS ENUM (
  'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'
);

-- ─── Billing enums ────────────────────────────────────────────────────────────
CREATE TYPE public.invoice_status AS ENUM (
  'DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'CANCELLED'
);

CREATE TYPE public.payment_method AS ENUM (
  'CASH', 'CARD', 'INSURANCE', 'BANK_TRANSFER', 'UPI'
);

-- ─── System enums ─────────────────────────────────────────────────────────────
CREATE TYPE public.notification_type AS ENUM (
  'INFO', 'WARNING', 'ALERT', 'SUCCESS'
);
