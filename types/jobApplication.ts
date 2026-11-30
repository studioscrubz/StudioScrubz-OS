export type ApplicationAddress = { street: string; unit: string | null; state: string; postalCode: string };
export type ApplicationReference = {
  name: string;
  type: "Business" | "Personal";
  relationship: string;
  phone: string | null;
  email: string | null;
};
export const JOB_APPLICATION_STATUSES=["New","Contacted","Interviewing","Selected","Declined"] as const;
export type JobApplicationStatus=typeof JOB_APPLICATION_STATUSES[number];
export type JobApplicationEvent={id:string;event_type:"Submitted"|"Status Changed"|"Notes Updated";from_status:string|null;to_status:string|null;actor_user_id:string|null;created_at:string};
export type JobApplication={id:string;opening_identifier:string;has_resume?:boolean;full_name:string;email:string;phone:string;city:string;mailing_address:ApplicationAddress|null;applicant_references:ApplicationReference[]|null;preferred_contact_method:"Email"|"Phone"|"Text";relevant_experience:string|null;reachable_networks:string|null;weekly_availability:string|null;relevant_experience_boolean:boolean|null;contact_interests:string[]|null;submission_version:number;fit_reason:string;status:JobApplicationStatus;internal_notes:string|null;notification_status:"Prepared"|"Sent"|"Failed";created_at:string;updated_at:string;events:JobApplicationEvent[]};
