export interface ExperienceRole {
  label: string;
  /** When this role was held, for jobs that contain several in a row. */
  period?: string;
  responsibilities: string[];
}

export interface Experience {
  title: string;
  company: string;
  period: string;
  logo?: string;
  roles?: ExperienceRole[];
  responsibilities?: string[];
}