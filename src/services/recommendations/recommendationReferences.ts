type Reference = {
  authors: string;
  year: number;
  title: string;
  url: string;
  finding: string;
  limitations: string;
  categories: string;
  supports: 'action' | 'design principle';
  context?: string;
  classification?:
    | 'direct research'
    | 'indirect research'
    | 'professional guidance';
};

export const recommendationReferences: Record<string, Reference> = {
  'attention-residue': {
    authors: 'Sophie Leroy',
    year: 2009,
    title:
      'Why is it so hard to do my work? The challenge of attention residue when switching between work tasks',
    url: 'https://doi.org/10.1016/j.obhdp.2009.04.002',
    finding:
      'In work-task experiments, thoughts about a previous unfinished task could carry over when participants switched.',
    limitations:
      'Work-task experiments do not establish the cost or purpose of any recorded app transition.',
    categories: 'Switching and app connections',
    supports: 'action',
    context:
      'Two experiments using unfinished work tasks and a subsequent task.',
    classification: 'indirect research',
  },
  monitoring: {
    authors:
      'Benjamin Harkin, Thomas L. Webb, Betty P. I. Chang, Andrew Prestwich, Mark Conner, Ian Kellar, Yael Benn and Paschal Sheeran',
    year: 2016,
    title:
      'Does monitoring goal progress promote goal attainment? A meta-analysis of the experimental evidence',
    url: 'https://doi.org/10.1037/bul0000025',
    finding:
      'Experimental interventions that increased monitoring of an existing goal improved goal attainment on average.',
    limitations:
      'Participants had goals. CognitiveGuard cannot infer the user’s goals or promise behavioural change.',
    categories: 'Activity, personal history and supportive observations',
    supports: 'design principle',
    context:
      'Experimental studies of monitoring progress toward a goal participants already had.',
    classification: 'indirect research',
  },
  'action-planning': {
    authors: 'Peter M. Gollwitzer and Paschal Sheeran',
    year: 2006,
    title:
      'Implementation intentions and goal achievement: A meta-analysis of effects and processes',
    url: 'https://doi.org/10.1016/S0065-2601(06)38002-1',
    finding:
      'Across studies, linking a chosen goal-directed action to a situation helped people act on intentions.',
    limitations:
      'Effects depend on the goal and context. These studies do not prescribe a number of app visits or a break interval.',
    categories: 'Checking, fragmentation, switching and continuous use',
    supports: 'action',
    context: 'Experimental planning studies across multiple goal domains.',
    classification: 'indirect research',
  },
  habits: {
    authors:
      'Phillippa Lally, Cornelia H. M. van Jaarsveld, Henry W. W. Potts and Jane Wardle',
    year: 2010,
    title: 'How are habits formed: Modelling habit formation in the real world',
    url: 'https://doi.org/10.1002/ejsp.674',
    finding:
      'Automaticity generally grew with repetition in a stable context, with substantial individual variability.',
    limitations:
      'Participants reported their own chosen eating, drinking or activity behaviours. App logs cannot measure automaticity.',
    categories: 'Timing and checking',
    supports: 'action',
    context:
      'Participants chose and repeated eating, drinking or activity behaviours in daily life.',
    classification: 'indirect research',
  },
  'personal-informatics': {
    authors: 'Ian Li, Anind Dey and Jodi Forlizzi',
    year: 2010,
    title: 'A Stage-Based Model of Personal Informatics Systems',
    url: 'https://www.ianli.com/publications/2010-ianli-chi-stage-based-model.pdf',
    finding:
      'Personal informatics design should connect collection, integration, reflection and action while making barriers visible.',
    limitations:
      'This CHI design model describes how people work with personal data and does not validate recommendation thresholds.',
    categories:
      'Activity, history, timing, fragmentation, connections and combined observations',
    supports: 'design principle',
    context:
      'Interviews and surveys of users and creators of personal informatics systems.',
    classification: 'indirect research',
  },
  'sleep-guidance': {
    authors: 'American Academy of Sleep Medicine',
    year: 2021,
    title: 'Healthy Sleep Habits',
    url: 'https://sleepeducation.org/healthy-sleep/healthy-sleep-habits/',
    finding:
      'General sleep-hygiene guidance includes considering less electronic-device use before intended bedtime.',
    limitations:
      'Professional guidance uses intended bedtime. CognitiveGuard only knows local clock hours and cannot evaluate sleep.',
    categories: 'Night-time activity',
    supports: 'action',
    context:
      'Public guidance about sleep hygiene and habits before a person’s intended bedtime.',
    classification: 'professional guidance',
  },
  autonomy: {
    authors: 'Richard M. Ryan and Edward L. Deci',
    year: 2000,
    title:
      'Self-determination theory and the facilitation of intrinsic motivation, social development, and well-being',
    url: 'https://pubmed.ncbi.nlm.nih.gov/11392867/',
    finding:
      'Autonomy-supportive contexts are important to self-determined motivation.',
    limitations:
      'The theory informs optional language. It does not validate the app or imply that fewer recorded visits are desirable.',
    categories: 'All categories',
    supports: 'design principle',
    context:
      'Review of motivation research across developmental, health and social settings.',
    classification: 'indirect research',
  },
  taxonomy: {
    authors: 'Susan Michie and colleagues',
    year: 2013,
    title:
      'The behavior change technique taxonomy (v1) of 93 hierarchically clustered techniques',
    url: 'https://pubmed.ncbi.nlm.nih.gov/23512568/',
    finding:
      'An international consensus taxonomy distinguishes techniques such as action planning, feedback and self-monitoring.',
    limitations:
      'A taxonomy classifies intervention content. It does not establish efficacy for these cards.',
    categories: 'All categories',
    supports: 'design principle',
    context:
      'International expert consensus used to classify behaviour-change techniques.',
  },
  'cognitive-load': {
    authors: 'John Sweller',
    year: 1988,
    title: 'Cognitive Load During Problem Solving: Effects on Learning',
    url: 'https://doi.org/10.1207/s15516709cog1202_4',
    finding:
      'In problem-solving and learning tasks, unnecessary demands could compete with learning.',
    limitations:
      'Work on instructional tasks informs the choice to keep cards concise. It does not validate the interface or measure cognitive load in app logs.',
    categories: 'Card presentation and progressive disclosure',
    supports: 'design principle',
    context:
      'Studies of problem solving and learning under different instructional demands.',
    classification: 'indirect research',
  },
  'micro-breaks': {
    authors:
      'Patricia Albulescu, Irina Macsinga, Andrei Rusu, Coralia Sulea, Alexandra Bodnaru and Bogdan Tudor Tulbure',
    year: 2022,
    title:
      'Give me a break! A systematic review and meta-analysis on the efficacy of micro-breaks for increasing well-being and performance',
    url: 'https://doi.org/10.1371/journal.pone.0272460',
    finding:
      'Short breaks showed small average improvements in fatigue and vigour. Overall performance did not reliably improve.',
    context:
      'Students and workers completing tasks in experimental and field studies.',
    limitations:
      'The tasks and break formats varied. Phone activity does not establish fatigue, and the study does not set an app usage threshold.',
    categories: 'Long stretches and general advice',
    supports: 'action',
    classification: 'indirect research',
  },
  'eye-breaks': {
    authors: 'American Academy of Ophthalmology',
    year: 2024,
    title: 'Computers, Digital Devices, and Eye Strain',
    url: 'https://www.aao.org/eye-health/diseases/computer-usage',
    finding:
      'The academy advises looking away periodically to give the eyes a break during screen use.',
    context: 'Public eye-comfort guidance for people using digital screens.',
    limitations:
      'Active app time does not show whether someone was looking at the screen or experiencing eye strain.',
    categories: 'Long stretches and general advice',
    supports: 'action',
    classification: 'professional guidance',
  },
  'ready-to-resume': {
    authors: 'Sophie Leroy and Theresa M. Glomb',
    year: 2018,
    title:
      'Tasks Interrupted: How Anticipating Time Pressure on Resumption of an Interrupted Task Causes Attention Residue and Low Performance on Interrupting Tasks and How a “Ready-to-Resume” Plan Mitigates the Effects',
    url: 'https://doi.org/10.1287/orsc.2017.1184',
    finding:
      'A brief plan for returning to an unfinished task helped participants in experiments involving interruptions.',
    context:
      'Work-task interruption studies involving plans to resume under time pressure.',
    limitations:
      'App changes do not establish that a task was interrupted. A note is an option only if the user recognises that situation.',
    categories: 'App switching and combined patterns',
    supports: 'action',
    classification: 'indirect research',
  },
  'notification-attention': {
    authors: 'Cary Stothart, Ainsley Mitchum and Courtney Yehnert',
    year: 2015,
    title: 'The attentional cost of receiving a cell phone notification',
    url: 'https://pubmed.ncbi.nlm.nih.gov/26121498/',
    finding:
      'Phone alerts disrupted performance in an attention-demanding laboratory task, including when phones were left untouched.',
    context: 'Laboratory participants in a sustained attention task.',
    limitations:
      'This is evidence about experimental alerts and task performance. App usage logs cannot show that someone got an alert or lost focus.',
    categories: 'Repeated visits and general advice',
    supports: 'action',
    classification: 'direct research',
  },
  'notification-batching': {
    authors:
      'Nicholas Fitz, Kostadin Kushlev, Ranjan Jagannathan, Terrel Lewis, Devang Paliwal and Dan Ariely',
    year: 2019,
    title: 'Batching smartphone notifications can improve well-being',
    url: 'https://doi.org/10.1016/j.chb.2019.07.016',
    finding:
      'Delivering alerts at fixed times changed some self-reported outcomes compared with usual delivery.',
    context:
      'A randomised field experiment with smartphone users assigned to different alert delivery schedules.',
    limitations:
      'Effects varied by outcome. This supports an optional alert experiment and provides no reason to silence important alerts.',
    categories: 'Repeated visits and general advice',
    supports: 'action',
    classification: 'direct research',
  },
  'phone-checking': {
    authors: 'Antti Oulasvirta, Tye Rattenbury, Lingyi Ma and Eeva Raita',
    year: 2012,
    title: 'Habits make smartphone use more pervasive',
    url: 'https://doi.org/10.1007/s00779-011-0412-2',
    finding:
      'Phone-use studies documented brief, repeated checking as one way people used smartphones.',
    context:
      'Several early smartphone-use studies, including observation of repeated visits.',
    limitations:
      'The work examined checking in context. CognitiveGuard cannot tell why a person opened an app or whether a visit was unwanted.',
    categories: 'Repeated visits and brief sessions',
    supports: 'action',
    classification: 'indirect research',
  },
  'digital-breaks': {
    authors:
      'Theda Radtke, Theresa Apel, Konstantin Schenkel, Jan Keller and Eike von Lindern',
    year: 2022,
    title:
      'Digital detox: An effective solution in the smartphone era? A systematic literature review',
    url: 'https://journals.sagepub.com/doi/10.1177/20501579211028647',
    finding:
      'Studies of temporary reductions in digital use reported mixed outcomes across interventions and people.',
    context:
      'A systematic review of studies that reduced or paused smartphone or social-media use.',
    limitations:
      'The review does not show that less phone time is better for everyone. A suggested swap is a voluntary trial that serves the user’s plans.',
    categories: 'Daily usage and general advice',
    supports: 'action',
    classification: 'indirect research',
  },
};
