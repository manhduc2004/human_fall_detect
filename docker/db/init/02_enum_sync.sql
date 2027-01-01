-- Keep PostgreSQL enums in sync with backend ORM enum values.
-- Safe to run on freshly initialized Docker databases.
ALTER TYPE public.audit_action ADD VALUE IF NOT EXISTS 'ORDER_UPDATED';
ALTER TYPE public.audit_action ADD VALUE IF NOT EXISTS 'ORDER_CANCELLED';
ALTER TYPE public.camera_protocol ADD VALUE IF NOT EXISTS 'HTTP';
