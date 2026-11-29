export type WorkStatus = "planned" | "in_progress" | "completed" | "cancelled";
export type ApprovalStatus = "draft" | "pending" | "approved" | "returned";

export type PersonRef = { id: string; full_name: string; employee_code: string; position?: string | null };

export type Vehicle = { id: string; code: string; plate: string; sort_order?: number; active?: boolean };

export type WorkPlan = {
  id: string;
  title: string;
  controller_id: string;
  location: string;
  start_at: string;
  end_at: string;
  work_type: string | null;
  description: string | null;
  status: WorkStatus;
  created_by: string;
  approval_status: ApprovalStatus;
  approved_by: string | null;
  approved_at: string | null;
  submitted_at: string | null;
  review_note: string | null;
  recurrence_group: string | null;
  cancel_requested_at: string | null;
  cancel_requested_by: string | null;
  cancel_reason: string | null;
  created_at?: string;
  updated_at?: string | null;
  controller?: PersonRef | null;
  creator?: PersonRef | null;
  approver?: PersonRef | null;
  cancel_requester?: PersonRef | null;
  work_plan_vehicles?: { vehicle_id: string; vehicle?: Vehicle | null }[];
  outage?: OutagePlan | null;
  work_result?: WorkResult | null;
  work_plan_members?: { employee_id: string; employee?: PersonRef | null }[];
};

export type WorkResult = {
  plan_id: string;
  outcome: "completed" | "partial" | "not_done";
  summary: string | null;
  actual_start: string | null;
  actual_end: string | null;
  issues: string | null;
  recorded_by: string | null;
  recorded_at: string;
  recorder?: PersonRef | null;
};

export type OutagePlan = {
  plan_id: string;
  feeder: string | null;
  area: string;
  customers: number | null;
  equipment: "transformer" | "switch_fuse" | "sf6_recloser" | null;
  outage_start: string;
  outage_end: string;
  notified: boolean;
  note: string | null;
};

export type Conflict = {
  plan_id: string;
  title: string;
  start_at: string;
  end_at: string;
  person_id: string;
  person_name: string;
};
