--
-- PostgreSQL database dump
--


-- Dumped from database version 19.0
-- Dumped by pg_dump version 19.0

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: audit_action; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.audit_action AS ENUM (
    'INCIDENT_CREATED',
    'STAGE2_UPDATED',
    'MUTED_ALERT',
    'UNMUTED_ALERT',
    'ACKNOWLEDGED',
    'MARKED_FALSE_ALARM',
    'CONFIRMED_FALL',
    'ESCALATED_TO_DOCTOR',
    'DOCTOR_ORDER_ADDED',
    'ORDER_COMPLETED',
    'RESOLVED',
    'NOTE_UPDATED'
);


--
-- Name: bed_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.bed_status AS ENUM (
    'AVAILABLE',
    'OCCUPIED',
    'MAINTENANCE'
);


--
-- Name: camera_protocol; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.camera_protocol AS ENUM (
    'RTSP',
    'USB',
    'WEBRTC',
    'OTHER'
);


--
-- Name: camera_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.camera_status AS ENUM (
    'ONLINE',
    'OFFLINE',
    'RECONNECTING'
);


--
-- Name: fall_risk_level; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.fall_risk_level AS ENUM (
    'LOW',
    'MEDIUM',
    'HIGH'
);


--
-- Name: incident_priority; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.incident_priority AS ENUM (
    'HIGH',
    'MEDIUM',
    'LOW'
);


--
-- Name: order_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.order_status AS ENUM (
    'ISSUED',
    'IN_PROGRESS',
    'COMPLETED',
    'CANCELLED'
);


--
-- Name: pipeline_event_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.pipeline_event_status AS ENUM (
    'INFO',
    'WARNING',
    'ERROR',
    'TIMEOUT'
);


--
-- Name: pipeline_source; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.pipeline_source AS ENUM (
    'CAMERA',
    'STAGE1_AI',
    'STAGE2_AI',
    'BACKEND'
);


--
-- Name: stage1_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.stage1_status AS ENUM (
    'NORMAL',
    'RF_CANDIDATE',
    'VERIFYING',
    'FALL_CONFIRMED',
    'TIMEOUT',
    'MODEL_UNAVAILABLE'
);


--
-- Name: stage2_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.stage2_status AS ENUM (
    'NOT_STARTED',
    'PENDING_ANALYSIS',
    'COMPLETED',
    'TIMEOUT',
    'MODEL_UNAVAILABLE',
    'SKIPPED'
);


--
-- Name: user_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.user_role AS ENUM (
    'NURSE',
    'DOCTOR'
);


--
-- Name: workflow_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.workflow_status AS ENUM (
    'PENDING',
    'ACKNOWLEDGED',
    'FALSE_ALARM',
    'ESCALATED',
    'ORDER_ISSUED',
    'RESOLVED'
);


--
-- Name: set_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: ai_pipeline_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_pipeline_logs (
    log_id uuid DEFAULT gen_random_uuid() NOT NULL,
    camera_id uuid NOT NULL,
    incident_id uuid,
    source public.pipeline_source NOT NULL,
    event_status public.pipeline_event_status NOT NULL,
    event_code character varying(64),
    message text,
    latency_ms integer,
    raw_payload jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_pipeline_latency_ms CHECK (((latency_ms IS NULL) OR (latency_ms >= 0)))
);


--
-- Name: TABLE ai_pipeline_logs; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.ai_pipeline_logs IS 'Phuc vu kiem thu: disconnect/reconnect, AI timeout, Stage 2 timeout, duplicate event.';


--
-- Name: COLUMN ai_pipeline_logs.incident_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.ai_pipeline_logs.incident_id IS 'Nullable cho log mat ket noi camera hoac timeout Stage 1';


--
-- Name: COLUMN ai_pipeline_logs.event_code; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.ai_pipeline_logs.event_code IS 'Vi du: CAM_DISCONNECTED, CAM_RECONNECTED, STAGE2_TIMEOUT, DUPLICATE_EVENT';


--
-- Name: COLUMN ai_pipeline_logs.raw_payload; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.ai_pipeline_logs.raw_payload IS 'Chi luu phia backend, KHONG tra ve UI Dieu duong/Bac si';


--
-- Name: beds; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.beds (
    bed_id uuid DEFAULT gen_random_uuid() NOT NULL,
    room_id uuid NOT NULL,
    bed_code character varying(32) NOT NULL,
    bed_label character varying(64),
    status public.bed_status DEFAULT 'AVAILABLE'::public.bed_status NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: COLUMN beds.bed_code; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.beds.bed_code IS 'Vi du: BED-01';


--
-- Name: cameras; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cameras (
    camera_id uuid DEFAULT gen_random_uuid() NOT NULL,
    camera_code character varying(40) NOT NULL,
    room_id uuid NOT NULL,
    bed_id uuid,
    stream_protocol public.camera_protocol DEFAULT 'RTSP'::public.camera_protocol NOT NULL,
    stream_url_ref character varying(255) NOT NULL,
    resolution character varying(32),
    target_fps integer,
    roi_config jsonb,
    status public.camera_status DEFAULT 'OFFLINE'::public.camera_status NOT NULL,
    last_heartbeat_at timestamp with time zone,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_camera_target_fps CHECK (((target_fps IS NULL) OR (target_fps > 0)))
);


--
-- Name: COLUMN cameras.camera_code; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.cameras.camera_code IS 'Vi du: CAM-P01-G01';


--
-- Name: COLUMN cameras.bed_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.cameras.bed_id IS 'Gan co dinh giuong trong MVP; null neu cam bao quat nhieu giuong';


--
-- Name: COLUMN cameras.stream_url_ref; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.cameras.stream_url_ref IS 'Ten bien moi truong / secret key, KHONG luu mat khau cam';


--
-- Name: COLUMN cameras.roi_config; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.cameras.roi_config IS 'Cau hinh vung ROI quan sat rieng benh nhan muc tieu';


--
-- Name: COLUMN cameras.last_heartbeat_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.cameras.last_heartbeat_at IS 'Thoi diem cap nhat cuoi hien thi tren UI';


--
-- Name: care_assignments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.care_assignments (
    care_assignment_id uuid DEFAULT gen_random_uuid() NOT NULL,
    patient_id uuid NOT NULL,
    nurse_id uuid NOT NULL,
    shift_code character varying(32),
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    ended_at timestamp with time zone,
    is_active boolean DEFAULT true NOT NULL,
    CONSTRAINT chk_care_dates CHECK (((ended_at IS NULL) OR (ended_at >= started_at)))
);


--
-- Name: TABLE care_assignments; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.care_assignments IS 'Dieu duong phu trach benh nhan theo ca (san sang mo rong luoi 6-7 benh nhan).';


--
-- Name: doctor_orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.doctor_orders (
    order_id uuid DEFAULT gen_random_uuid() NOT NULL,
    incident_id uuid NOT NULL,
    patient_id uuid NOT NULL,
    doctor_id uuid NOT NULL,
    assessment_note text,
    order_content text NOT NULL,
    status public.order_status DEFAULT 'ISSUED'::public.order_status NOT NULL,
    executed_by_nurse_id uuid,
    executed_at timestamp with time zone,
    execution_note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: COLUMN doctor_orders.assessment_note; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.doctor_orders.assessment_note IS 'Danh gia lam sang cua Bac si';


--
-- Name: COLUMN doctor_orders.order_content; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.doctor_orders.order_content IS 'Noi dung y lenh / huong dan theo doi';


--
-- Name: incident_audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.incident_audit_logs (
    audit_id uuid DEFAULT gen_random_uuid() NOT NULL,
    incident_id uuid NOT NULL,
    actor_id uuid,
    actor_role_snapshot character varying(32) NOT NULL,
    action public.audit_action NOT NULL,
    from_status public.workflow_status,
    to_status public.workflow_status,
    note text,
    metadata jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_actor_role_snapshot CHECK (((actor_role_snapshot)::text = ANY ((ARRAY['SYSTEM'::character varying, 'NURSE'::character varying, 'DOCTOR'::character varying])::text[])))
);


--
-- Name: TABLE incident_audit_logs; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.incident_audit_logs IS 'Nhat ky thay doi bat bien (append-only): chi INSERT, khong UPDATE/DELETE.';


--
-- Name: COLUMN incident_audit_logs.actor_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.incident_audit_logs.actor_id IS 'Null neu thao tac tu dong cua SYSTEM / AI';


--
-- Name: COLUMN incident_audit_logs.actor_role_snapshot; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.incident_audit_logs.actor_role_snapshot IS 'SYSTEM | NURSE | DOCTOR';


--
-- Name: incidents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.incidents (
    incident_id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_key character varying(128) NOT NULL,
    candidate_id character varying(64),
    camera_id uuid NOT NULL,
    room_id uuid NOT NULL,
    bed_id uuid,
    patient_id uuid NOT NULL,
    detected_at timestamp with time zone NOT NULL,
    stream_timestamp_ms bigint,
    stage1_status public.stage1_status DEFAULT 'NORMAL'::public.stage1_status NOT NULL,
    rf_score numeric(5,4),
    gate_reason character varying(255),
    stage2_status public.stage2_status DEFAULT 'NOT_STARTED'::public.stage2_status NOT NULL,
    surface_label character varying(64),
    surface_confidence numeric(5,4),
    surface_updated_at timestamp with time zone,
    snapshot_path character varying(512),
    clip_path character varying(512),
    priority_level public.incident_priority DEFAULT 'HIGH'::public.incident_priority NOT NULL,
    workflow_status public.workflow_status DEFAULT 'PENDING'::public.workflow_status NOT NULL,
    nurse_verified_fall boolean,
    false_alarm_reason text,
    nurse_note text,
    acknowledged_by uuid,
    acknowledged_at timestamp with time zone,
    verified_by uuid,
    verified_at timestamp with time zone,
    escalated_to_doctor_id uuid,
    escalated_at timestamp with time zone,
    resolved_by uuid,
    resolved_at timestamp with time zone,
    model_version_info jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_false_alarm_reason CHECK (((workflow_status <> 'FALSE_ALARM'::public.workflow_status) OR ((false_alarm_reason IS NOT NULL) AND (length(TRIM(BOTH FROM false_alarm_reason)) > 0)))),
    CONSTRAINT chk_rf_score_range CHECK (((rf_score IS NULL) OR ((rf_score >= (0)::numeric) AND (rf_score <= (1)::numeric)))),
    CONSTRAINT chk_surface_conf_range CHECK (((surface_confidence IS NULL) OR ((surface_confidence >= (0)::numeric) AND (surface_confidence <= (1)::numeric))))
);


--
-- Name: TABLE incidents; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.incidents IS 'Moi event Stage 1 tao 1 incident duy nhat; ket qua Stage 2 chi UPDATE ban ghi nay.';


--
-- Name: COLUMN incidents.event_key; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.incidents.event_key IS 'Khoa chong trung (idempotency): camera_code + candidate_id';


--
-- Name: COLUMN incidents.candidate_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.incidents.candidate_id IS 'Ma candidate tu Stage 1';


--
-- Name: COLUMN incidents.detected_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.incidents.detected_at IS 'Thoi diem server nhan xac nhan Stage 1';


--
-- Name: COLUMN incidents.stream_timestamp_ms; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.incidents.stream_timestamp_ms IS 'Thoi diem tuong doi trong luong stream (ms)';


--
-- Name: COLUMN incidents.rf_score; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.incidents.rf_score IS 'Null neu model khong cung cap';


--
-- Name: COLUMN incidents.surface_label; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.incidents.surface_label IS 'Null khi dang phan tich hoac model khong tra ve';


--
-- Name: COLUMN incidents.surface_confidence; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.incidents.surface_confidence IS 'Tuyet doi khong bia confidence neu model khong tra';


--
-- Name: COLUMN incidents.priority_level; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.incidents.priority_level IS 'Muc uu tien UI, KHONG phai chan doan';


--
-- Name: COLUMN incidents.nurse_verified_fall; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.incidents.nurse_verified_fall IS 'null: chua xac minh, true: nga that, false: bao nham';


--
-- Name: COLUMN incidents.false_alarm_reason; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.incidents.false_alarm_reason IS 'Bat buoc khi workflow_status = FALSE_ALARM';


--
-- Name: patient_bed_assignments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.patient_bed_assignments (
    assignment_id uuid DEFAULT gen_random_uuid() NOT NULL,
    patient_id uuid NOT NULL,
    bed_id uuid NOT NULL,
    assigned_at timestamp with time zone DEFAULT now() NOT NULL,
    released_at timestamp with time zone,
    is_active boolean DEFAULT true NOT NULL,
    CONSTRAINT chk_patient_bed_dates CHECK (((released_at IS NULL) OR (released_at >= assigned_at)))
);


--
-- Name: TABLE patient_bed_assignments; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.patient_bed_assignments IS 'Lich su nam giuong. MVP co 1 ban ghi active cho BED-01 <-> PT-001.';


--
-- Name: patients; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.patients (
    patient_id uuid DEFAULT gen_random_uuid() NOT NULL,
    patient_code character varying(32) NOT NULL,
    full_name character varying(120) NOT NULL,
    dob date,
    gender character varying(16),
    fall_risk_level public.fall_risk_level DEFAULT 'MEDIUM'::public.fall_risk_level NOT NULL,
    primary_doctor_id uuid,
    emergency_contact_name character varying(120),
    emergency_contact_phone character varying(30),
    medical_summary text,
    is_demo_data boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: COLUMN patients.patient_code; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.patients.patient_code IS 'Vi du: PT-001';


--
-- Name: COLUMN patients.primary_doctor_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.patients.primary_doctor_id IS 'Bac si chinh phu trach';


--
-- Name: COLUMN patients.medical_summary; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.patients.medical_summary IS 'Thong tin nhay cam, chi hien o trang ho so co quyen';


--
-- Name: COLUMN patients.is_demo_data; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.patients.is_demo_data IS 'Gan nhan Du lieu demo tren UI';


--
-- Name: rooms; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rooms (
    room_id uuid DEFAULT gen_random_uuid() NOT NULL,
    room_code character varying(32) NOT NULL,
    room_name character varying(100) NOT NULL,
    building character varying(64),
    floor character varying(32),
    department character varying(100),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: COLUMN rooms.room_code; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.rooms.room_code IS 'Vi du: ROOM-01';


--
-- Name: COLUMN rooms.building; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.rooms.building IS 'Ho tro mo rong vi tri 5 cap';


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    user_id uuid DEFAULT gen_random_uuid() NOT NULL,
    username character varying(64) NOT NULL,
    password_hash character varying(255) NOT NULL,
    full_name character varying(120) NOT NULL,
    role public.user_role NOT NULL,
    department character varying(100),
    specialty character varying(100),
    internal_ext character varying(20),
    phone character varying(30),
    shift_code character varying(30),
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE users; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.users IS 'Tai khoan Dieu duong va Bac si (khong co tai khoan ky thuat trong UI MVP).';


--
-- Name: COLUMN users.role; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.users.role IS 'RBAC phia backend';


--
-- Name: COLUMN users.specialty; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.users.specialty IS 'Chu yeu dung cho Bac si';


--
-- Name: COLUMN users.internal_ext; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.users.internal_ext IS 'So may le noi bo';


--
-- Name: ai_pipeline_logs ai_pipeline_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_pipeline_logs
    ADD CONSTRAINT ai_pipeline_logs_pkey PRIMARY KEY (log_id);


--
-- Name: beds beds_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.beds
    ADD CONSTRAINT beds_pkey PRIMARY KEY (bed_id);


--
-- Name: cameras cameras_camera_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cameras
    ADD CONSTRAINT cameras_camera_code_key UNIQUE (camera_code);


--
-- Name: cameras cameras_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cameras
    ADD CONSTRAINT cameras_pkey PRIMARY KEY (camera_id);


--
-- Name: care_assignments care_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.care_assignments
    ADD CONSTRAINT care_assignments_pkey PRIMARY KEY (care_assignment_id);


--
-- Name: doctor_orders doctor_orders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.doctor_orders
    ADD CONSTRAINT doctor_orders_pkey PRIMARY KEY (order_id);


--
-- Name: incident_audit_logs incident_audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incident_audit_logs
    ADD CONSTRAINT incident_audit_logs_pkey PRIMARY KEY (audit_id);


--
-- Name: incidents incidents_event_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT incidents_event_key_key UNIQUE (event_key);


--
-- Name: incidents incidents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT incidents_pkey PRIMARY KEY (incident_id);


--
-- Name: patient_bed_assignments patient_bed_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_bed_assignments
    ADD CONSTRAINT patient_bed_assignments_pkey PRIMARY KEY (assignment_id);


--
-- Name: patients patients_patient_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patients
    ADD CONSTRAINT patients_patient_code_key UNIQUE (patient_code);


--
-- Name: patients patients_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patients
    ADD CONSTRAINT patients_pkey PRIMARY KEY (patient_id);


--
-- Name: rooms rooms_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rooms
    ADD CONSTRAINT rooms_pkey PRIMARY KEY (room_id);


--
-- Name: rooms rooms_room_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rooms
    ADD CONSTRAINT rooms_room_code_key UNIQUE (room_code);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (user_id);


--
-- Name: users users_username_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_username_key UNIQUE (username);


--
-- Name: idx_audit_actor; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_actor ON public.incident_audit_logs USING btree (actor_id);


--
-- Name: idx_audit_incident_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_incident_time ON public.incident_audit_logs USING btree (incident_id, created_at);


--
-- Name: idx_cameras_room_bed; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cameras_room_bed ON public.cameras USING btree (room_id, bed_id);


--
-- Name: idx_cameras_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cameras_status ON public.cameras USING btree (status);


--
-- Name: idx_care_nurse_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_care_nurse_active ON public.care_assignments USING btree (nurse_id, is_active);


--
-- Name: idx_care_patient_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_care_patient_active ON public.care_assignments USING btree (patient_id, is_active);


--
-- Name: idx_incidents_camera; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_incidents_camera ON public.incidents USING btree (camera_id);


--
-- Name: idx_incidents_doctor_queue; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_incidents_doctor_queue ON public.incidents USING btree (escalated_to_doctor_id, workflow_status);


--
-- Name: idx_incidents_patient_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_incidents_patient_time ON public.incidents USING btree (patient_id, detected_at);


--
-- Name: idx_incidents_status_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_incidents_status_time ON public.incidents USING btree (workflow_status, detected_at);


--
-- Name: idx_orders_incident; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_incident ON public.doctor_orders USING btree (incident_id);


--
-- Name: idx_orders_patient_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_patient_time ON public.doctor_orders USING btree (patient_id, created_at);


--
-- Name: idx_orders_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_status ON public.doctor_orders USING btree (status, created_at);


--
-- Name: idx_pba_bed_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pba_bed_active ON public.patient_bed_assignments USING btree (bed_id, is_active);


--
-- Name: idx_pba_patient_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pba_patient_active ON public.patient_bed_assignments USING btree (patient_id, is_active);


--
-- Name: idx_pipeline_cam_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pipeline_cam_time ON public.ai_pipeline_logs USING btree (camera_id, created_at);


--
-- Name: idx_pipeline_incident; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pipeline_incident ON public.ai_pipeline_logs USING btree (incident_id);


--
-- Name: idx_pipeline_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pipeline_status ON public.ai_pipeline_logs USING btree (event_status);


--
-- Name: uq_active_bed; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_active_bed ON public.patient_bed_assignments USING btree (bed_id) WHERE (is_active = true);


--
-- Name: uq_active_care_pair; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_active_care_pair ON public.care_assignments USING btree (patient_id, nurse_id) WHERE (is_active = true);


--
-- Name: uq_active_patient_bed; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_active_patient_bed ON public.patient_bed_assignments USING btree (patient_id) WHERE (is_active = true);


--
-- Name: uq_beds_room_code; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_beds_room_code ON public.beds USING btree (room_id, bed_code);


--
-- Name: cameras trg_cameras_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_cameras_updated_at BEFORE UPDATE ON public.cameras FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: doctor_orders trg_doctor_orders_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_doctor_orders_updated_at BEFORE UPDATE ON public.doctor_orders FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: incidents trg_incidents_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_incidents_updated_at BEFORE UPDATE ON public.incidents FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: patients trg_patients_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_patients_updated_at BEFORE UPDATE ON public.patients FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: users trg_users_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: ai_pipeline_logs ai_pipeline_logs_camera_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_pipeline_logs
    ADD CONSTRAINT ai_pipeline_logs_camera_id_fkey FOREIGN KEY (camera_id) REFERENCES public.cameras(camera_id) DEFERRABLE;


--
-- Name: ai_pipeline_logs ai_pipeline_logs_incident_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_pipeline_logs
    ADD CONSTRAINT ai_pipeline_logs_incident_id_fkey FOREIGN KEY (incident_id) REFERENCES public.incidents(incident_id) DEFERRABLE;


--
-- Name: beds beds_room_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.beds
    ADD CONSTRAINT beds_room_id_fkey FOREIGN KEY (room_id) REFERENCES public.rooms(room_id) DEFERRABLE;


--
-- Name: cameras cameras_bed_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cameras
    ADD CONSTRAINT cameras_bed_id_fkey FOREIGN KEY (bed_id) REFERENCES public.beds(bed_id) DEFERRABLE;


--
-- Name: cameras cameras_room_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cameras
    ADD CONSTRAINT cameras_room_id_fkey FOREIGN KEY (room_id) REFERENCES public.rooms(room_id) DEFERRABLE;


--
-- Name: care_assignments care_assignments_nurse_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.care_assignments
    ADD CONSTRAINT care_assignments_nurse_id_fkey FOREIGN KEY (nurse_id) REFERENCES public.users(user_id) DEFERRABLE;


--
-- Name: care_assignments care_assignments_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.care_assignments
    ADD CONSTRAINT care_assignments_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES public.patients(patient_id) DEFERRABLE;


--
-- Name: doctor_orders doctor_orders_doctor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.doctor_orders
    ADD CONSTRAINT doctor_orders_doctor_id_fkey FOREIGN KEY (doctor_id) REFERENCES public.users(user_id) DEFERRABLE;


--
-- Name: doctor_orders doctor_orders_executed_by_nurse_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.doctor_orders
    ADD CONSTRAINT doctor_orders_executed_by_nurse_id_fkey FOREIGN KEY (executed_by_nurse_id) REFERENCES public.users(user_id) DEFERRABLE;


--
-- Name: doctor_orders doctor_orders_incident_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.doctor_orders
    ADD CONSTRAINT doctor_orders_incident_id_fkey FOREIGN KEY (incident_id) REFERENCES public.incidents(incident_id) DEFERRABLE;


--
-- Name: doctor_orders doctor_orders_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.doctor_orders
    ADD CONSTRAINT doctor_orders_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES public.patients(patient_id) DEFERRABLE;


--
-- Name: incident_audit_logs incident_audit_logs_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incident_audit_logs
    ADD CONSTRAINT incident_audit_logs_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(user_id) DEFERRABLE;


--
-- Name: incident_audit_logs incident_audit_logs_incident_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incident_audit_logs
    ADD CONSTRAINT incident_audit_logs_incident_id_fkey FOREIGN KEY (incident_id) REFERENCES public.incidents(incident_id) DEFERRABLE;


--
-- Name: incidents incidents_acknowledged_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT incidents_acknowledged_by_fkey FOREIGN KEY (acknowledged_by) REFERENCES public.users(user_id) DEFERRABLE;


--
-- Name: incidents incidents_bed_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT incidents_bed_id_fkey FOREIGN KEY (bed_id) REFERENCES public.beds(bed_id) DEFERRABLE;


--
-- Name: incidents incidents_camera_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT incidents_camera_id_fkey FOREIGN KEY (camera_id) REFERENCES public.cameras(camera_id) DEFERRABLE;


--
-- Name: incidents incidents_escalated_to_doctor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT incidents_escalated_to_doctor_id_fkey FOREIGN KEY (escalated_to_doctor_id) REFERENCES public.users(user_id) DEFERRABLE;


--
-- Name: incidents incidents_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT incidents_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES public.patients(patient_id) DEFERRABLE;


--
-- Name: incidents incidents_resolved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT incidents_resolved_by_fkey FOREIGN KEY (resolved_by) REFERENCES public.users(user_id) DEFERRABLE;


--
-- Name: incidents incidents_room_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT incidents_room_id_fkey FOREIGN KEY (room_id) REFERENCES public.rooms(room_id) DEFERRABLE;


--
-- Name: incidents incidents_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT incidents_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(user_id) DEFERRABLE;


--
-- Name: patient_bed_assignments patient_bed_assignments_bed_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_bed_assignments
    ADD CONSTRAINT patient_bed_assignments_bed_id_fkey FOREIGN KEY (bed_id) REFERENCES public.beds(bed_id) DEFERRABLE;


--
-- Name: patient_bed_assignments patient_bed_assignments_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_bed_assignments
    ADD CONSTRAINT patient_bed_assignments_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES public.patients(patient_id) DEFERRABLE;


--
-- Name: patients patients_primary_doctor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patients
    ADD CONSTRAINT patients_primary_doctor_id_fkey FOREIGN KEY (primary_doctor_id) REFERENCES public.users(user_id) DEFERRABLE;


--
-- PostgreSQL database dump complete
--


