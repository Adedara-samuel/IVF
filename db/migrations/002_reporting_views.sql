-- Read-only relational views over the record store, for reporting tools (Metabase, Power BI, psql).

CREATE OR REPLACE VIEW v_patients AS
SELECT hospital,
       id,
       data->>'prn'        AS prn,
       data->>'firstName'  AS first_name,
       data->>'lastName'   AS last_name,
       data->>'sex'        AS sex,
       (data->>'dob')::date AS dob,
       data->>'phone'      AS phone,
       data->'payer'->>'category' AS payer,
       data->>'branchId'   AS branch_id,
       (data->>'createdAt')::timestamptz AS registered_at
FROM records
WHERE store = 'persons' AND collection = 'persons' AND NOT deleted;

CREATE OR REPLACE VIEW v_episodes AS
SELECT hospital,
       id,
       data->>'ivfNo'      AS ivf_no,
       data->>'patientId'  AS patient_id,
       data->>'type'       AS type,
       data->>'status'     AS status,
       data->>'doctorId'   AS doctor_id,
       (data->>'openedAt')::date AS opened_at,
       (data->>'closedAt')::date AS closed_at,
       data->>'closeReason' AS close_reason
FROM records
WHERE store = 'episodes' AND collection = 'episodes' AND NOT deleted;

CREATE OR REPLACE VIEW v_cycles AS
SELECT hospital,
       id,
       data->>'episodeId'  AS episode_id,
       (data->>'number')::int AS number,
       data->>'kind'       AS kind,
       data->>'protocol'   AS protocol,
       data->>'stage'      AS stage,
       data->>'outcome'    AS outcome,
       (data->>'startDate')::date AS start_date
FROM records
WHERE store = 'cycles' AND collection = 'cycles' AND NOT deleted;

CREATE OR REPLACE VIEW v_payments AS
SELECT hospital,
       id,
       data->>'episodeId'  AS episode_id,
       (data->>'amount')::numeric AS amount,
       data->>'method'     AS method,
       data->>'receiptNo'  AS receipt_no,
       (data->>'at')::timestamptz AS paid_at
FROM records
WHERE store = 'billing' AND collection = 'payments' AND NOT deleted;

CREATE OR REPLACE VIEW v_charges AS
SELECT hospital,
       id,
       data->>'episodeId'  AS episode_id,
       data->>'department' AS department,
       data->>'description' AS description,
       (data->>'amount')::numeric AS amount,
       (data->>'paid')::numeric AS paid,
       data->>'status'     AS status,
       (data->>'at')::timestamptz AS charged_at
FROM records
WHERE store = 'billing' AND collection = 'charges' AND NOT deleted;
