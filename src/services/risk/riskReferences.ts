import { freezeRisk } from './riskTypes';

export const riskReferences = freezeRisk({
  RYDING_2020: {
    authors: 'Francesca C. Ryding and Daria J. Kuss',
    year: 2020,
    title:
      'Passive objective measures in the assessment of problematic smartphone use: A systematic review',
    url: 'https://doi.org/10.1016/j.abrep.2020.100257',
    relevance: 'Direct measurement support',
    finding:
      'The review identified passive logging methods that record usage duration and patterns such as checking.',
    limitation:
      'Studies varied in methods and constructs. Observability alone does not establish a risk threshold.',
  },
  HARRIS_2020: {
    authors:
      'Bethany Harris, Timothy Regan, Jordan Schueler and Sherecce A. Fields',
    year: 2020,
    title:
      'Problematic Mobile Phone and Smartphone Use Scales: A Systematic Review',
    url: 'https://doi.org/10.3389/fpsyg.2020.00672',
    relevance: 'Indirect conceptual relevance',
    finding:
      'The review describes heterogeneity in self-report scales and the criteria used to assess problematic use.',
    limitation:
      'Self-report instruments and passive usage measurements represent different constructs.',
  },
  EXECUTIVE_FUNCTIONS_2023: {
    authors:
      'Andree Hartanto, Yi Jing Chua, Frosch Yi Xuan Quek, Joax Wong and Wei Ming Ooi',
    year: 2023,
    title:
      'Problematic smartphone usage, objective smartphone engagement, and executive functions: A latent variable analysis',
    url: 'https://pubmed.ncbi.nlm.nih.gov/37188861/',
    relevance: 'Negative findings for objective engagement',
    finding:
      'The study found no evidence linking logged screen time or checking to deficits in the tested executive functions.',
    limitation:
      'The sample comprised 260 young adults. Findings concern these measures and this study population.',
  },
  DETERS_SCHOEDEL_2024: {
    authors: 'Fenne große Deters and Ramona Schoedel',
    year: 2024,
    title:
      'Keep on scrolling? Using intensive longitudinal smartphone sensing data to assess how everyday smartphone usage behaviors are related to well-being',
    url: 'https://doi.org/10.1016/j.chb.2023.107977',
    relevance:
      'Direct measurement support and mixed or weak well-being associations',
    finding:
      'Intensive sensing captured everyday smartphone use. Associations with well-being depended on the measure and were generally small.',
    limitation:
      'Observational associations depend on the sample, timescale and operational definition.',
  },
  OULASVIRTA_2012: {
    authors: 'Antti Oulasvirta, Tye Rattenbury, Lingyi Ma and Eeva Raita',
    year: 2012,
    title: 'Habits make smartphone use more pervasive',
    url: 'https://doi.org/10.1007/s00779-011-0412-2',
    relevance: 'Direct observation of brief, repeated checking',
    finding:
      'The authors describe repetitive brief inspection of dynamic content in empirical studies of smartphone use.',
    limitation:
      'The app uses a project-defined session and return rule. A logged return cannot establish habit or intention.',
  },
  CARTER_2016: {
    authors:
      'Ben Carter, Philippa Rees, Lauren Hale, Darsharna Bhattacharjee and Mandar S. Paradkar',
    year: 2016,
    title:
      'Association Between Portable Screen-Based Media Device Access or Use and Sleep Outcomes: A Systematic Review and Meta-analysis',
    url: 'https://doi.org/10.1001/jamapediatrics.2016.2341',
    relevance: 'Indirect, population-specific relevance to night-time use',
    finding:
      'Device access or use in the sleep environment was associated with adverse sleep outcomes in children and adolescents.',
    limitation:
      'The study concerns a paediatric population and bedtime exposure. It supplies no adult thresholds for app-defined clock windows.',
  },
});

export type RiskReferenceId = keyof typeof riskReferences;
