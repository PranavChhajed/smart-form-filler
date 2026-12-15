// Add a field here to make it available in settings, matching, and review.
const f = (id, label, aliases, autocomplete = '', type = 'text') => ({ id, label, aliases: [label, ...aliases], autocomplete, type });
export const sections = [
  { name: 'Personal information', fields: [
    f('firstName', 'First name', ['given name', 'forename'], 'given-name'),
    f('middleName', 'Middle name', ['additional name'], 'additional-name'),
    f('lastName', 'Last name', ['surname', 'family name'], 'family-name'),
    f('fullName', 'Full name', ['your name', 'applicant name', 'candidate name', 'name'], 'name'),
    f('dob', 'Date of birth', ['birth date', 'birthday', 'dob'], 'bday', 'date'),
    f('gender', 'Gender', ['sex'], 'sex'),
    f('nationality', 'Nationality', ['citizenship']),
    f('phone', 'Phone number', ['phone', 'mobile', 'mobile number', 'telephone', 'contact number'], 'tel', 'tel'),
    f('email', 'Email address', ['email', 'e mail', 'personal email', 'contact email'], 'email', 'email')
  ]},
  { name: 'Address', fields: [
    f('address1', 'Address line 1', ['street address', 'address', 'street', 'address 1'], 'address-line1'),
    f('address2', 'Address line 2', ['apartment', 'suite', 'address 2'], 'address-line2'),
    f('city', 'City', ['town', 'city town', 'current location', 'locality'], 'address-level2'),
    f('state', 'State', ['province', 'region', 'state province'], 'address-level1'),
    f('country', 'Country', ['country region', 'country of residence'], 'country-name'),
    f('postalCode', 'Postal code', ['zip', 'zip code', 'postcode', 'pin code', 'pincode'], 'postal-code')
  ]},
  { name: 'Education', fields: [
    f('institution', 'Institution', ['college', 'college name', 'university', 'university name', 'institution name']),
    f('degree', 'Degree', ['degree programme', 'degree program', 'course']),
    f('department', 'Department', ['branch', 'academic department']),
    f('specialisation', 'Specialisation', ['specialization', 'major', 'field of study']),
    f('studyYear', 'Current year of study', ['study year', 'academic year', 'year of study']),
    f('graduationYear', 'Graduation year', ['year of graduation', 'expected graduation']),
    f('gpa', 'CGPA / GPA', ['gpa', 'cgpa', 'grade point average']),
    f('school', 'School name', ['school', 'high school', 'secondary school']),
    f('qualifications', 'Previous qualifications', ['qualifications', 'prior qualifications'], '', 'textarea')
  ]},
  { name: 'Professional information', fields: [
    f('occupation', 'Current occupation', ['occupation', 'job title', 'profession'], 'organization-title'),
    f('company', 'Company', ['employer', 'company name', 'organization'], 'organization'),
    f('experience', 'Work experience', ['experience', 'years of experience', 'professional experience'], '', 'textarea'),
    f('skills', 'Skills', ['technical skills', 'skill set'], '', 'textarea'),
    f('linkedin', 'LinkedIn URL', ['linkedin', 'linkedin profile'], '', 'url'),
    f('github', 'GitHub URL', ['github', 'github profile'], '', 'url'),
    f('portfolio', 'Portfolio URL', ['portfolio', 'personal website', 'website'], 'url', 'url'),
    f('resume', 'Resume URL', ['resume link', 'cv url', 'cv link'], '', 'url')
  ]}
];
export const fields = sections.flatMap(s => s.fields);
export function definitions(profile) {
  return [...fields, ...(profile.custom || []).map(c => ({ id: c.id, label: c.label, aliases: [c.label], type: c.type || 'text' }))];
}
export function profileValues(profile) {
  const values = { ...profile.values };
  if (!values.fullName) values.fullName = [values.firstName, values.middleName, values.lastName].filter(Boolean).join(' ');
  for (const c of profile.custom || []) values[c.id] = c.value;
  return values;
}
