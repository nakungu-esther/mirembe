import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useFieldArray, useForm, type FieldPath } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, ArrowLeft, ArrowRight, Check, Clock, Eye, EyeOff, FileText, Info, Loader2, MapPin, Plus, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { AuthShell } from '@/components/auth/AuthShell';
import { Logo } from '@/components/common/Logo';
import { DistrictField, DistrictsMultiField, SelectField, TextareaField, TextField, applyServerErrors } from '@/components/forms/fields';
import { MultiServiceSelector } from '@/components/registration/MultiServiceSelector';
import { ServiceRegistrationForm, emptyService, type ServiceFormValue } from '@/components/registration/ServiceRegistrationForm';
import { CategoryChip } from '@/components/directory/OrganisationCard';
import { AVAILABILITY, ORGANISATION_TYPES, availabilityInfo, isOrganisationType, organisationType, serviceCategory } from '@/constants/directory';
import { authService } from '@/services/authService';
import { api, ApiError, errorMessage } from '@/services/api';
import { useActionMutation } from '@/hooks/useActionMutation';
import { cn } from '@/lib/utils';
import { formatDate } from '@/utils/format';
import type {
  DirectoryOrganisationType, LocationVisibility, OrganisationRegistrationRequest, OrganisationRegistrationResponse, RegistrationDetailsInput, ServiceAvailability, ServiceCategoryKey,
} from '@/types/directory';

// The map (Leaflet) loads only when the location section is shown.
const LocationPicker = lazy(() => import('@/components/map/LocationPicker').then((m) => ({ default: m.LocationPicker })));

/** Services whose exact location could put the people they support at risk. */
const SENSITIVE_CATEGORIES = ['SHELTER', 'REHABILITATION', 'PROTECTION', 'WOMEN_FAMILY'];

// ---------------- Validation ----------------
// Every field is a string (or string array) while editing; numbers and booleans are converted on submit.

const text = (max: number) => z.string().trim().max(max);
const required = (msg: string, max = 200) => z.string().trim().min(1, msg).max(max);
const email = (msg: string) => z.string().trim().min(1, msg).pipe(z.email('Enter a valid email address'));
const count = z.string().trim().regex(/^\d{0,6}$/, 'Enter a whole number');
const today = () => new Date().toISOString().slice(0, 10);
const coordinate = (label: string, min: number, max: number) =>
  z.string().trim().min(1, 'Set your location on the map, or enter it')
    .refine((v) => v === '' || (Number.isFinite(Number(v)) && Number(v) >= min && Number(v) <= max), `${label} must be in Uganda (between ${min} and ${max})`);

const serviceSchema = z.object({
  category: z.string(),
  name: required('Name the service', 120).pipe(z.string().min(2, 'Name the service')),
  description: required('Describe what the service provides', 1000).pipe(z.string().min(10, 'Describe the service in at least 10 characters')),
  assistanceType: required('Choose the type of assistance'),
  eligibility: required('Say who is eligible', 600),
  districtsServed: z.array(z.string()).min(1, 'Add at least one district'),
  targetBeneficiaries: z.array(z.string()).min(1, 'Choose who the service is for'),
  availability: required('Choose the current availability'),
  capacity: count,
  referralRequirements: text(600),
  applicationInstructions: required('Explain how people can apply or make contact', 600),
});

const schema = z
  .object({
    // Step 1. There is no administrator option: nobody can register as ADMIN.
    type: z.enum(['NGO', 'CBO', 'REHABILITATION_CENTRE'], 'Choose the type of organisation'),
    name: required('Enter the registered organisation name', 160).pipe(z.string().min(3, 'Enter the registered organisation name')),
    description: required('Describe your organisation', 2000).pipe(z.string().min(20, 'Describe your work in at least 20 characters')),
    email: email('Enter the official email'),
    phone: required('Enter a phone number', 40).pipe(z.string().min(7, 'Enter a valid phone number')),
    district: z.string().min(2, 'Choose a district'),
    address: required('Enter the physical address', 300).pipe(z.string().min(3, 'Enter the physical address')),
    latitude: coordinate('Latitude', -1.6, 4.4),
    longitude: coordinate('Longitude', 29.4, 35.1),
    website: text(200).refine((v) => !v || /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(v), 'Enter a valid web address'),
    // Step 2. Which of these are required depends on the type (see superRefine below).
    ngoOrigin: z.enum(['UGANDAN', 'FOREIGN']),
    countryOfIncorporation: text(80), foreignRegistrationNumber: text(80),
    ursbNumber: text(80), ngoBureauNumber: text(80), certificateNumber: text(80), permitNumber: text(80), permitExpiry: text(10),
    cboRegistrationNumber: text(80), registrationDistrict: text(80), subcounty: text(80), issuingAuthority: text(160),
    legalEntityType: text(100), certificateIssueDate: text(10), permitIssueDate: text(10), licenceIssueDate: text(10),
    legalRegistrationNumber: text(80), licenceType: text(160), licensingAuthority: text(160), licenceNumber: text(80), licenceExpiry: text(10),
    // Step 3
    categories: z.array(z.string()).min(1, 'Choose at least one service your organisation provides'),
    services: z.array(serviceSchema),
    // Step 4
    districtsServed: z.array(z.string()).min(1, 'Add at least one district you serve'),
    communitiesServed: text(500),
    operatingHours: required('Enter your operating hours', 200),
    availability: required('Choose your current availability'),
    capacity: count,
    locationVisibility: z.string().refine((x) => ['EXACT', 'APPROXIMATE'].includes(x), 'Choose how your location is shown'),
    // Strings, not z.enum: an unset enum would stop the cross-field checks below from running on earlier steps.
    acceptsPublicEnquiries: z.string().refine((x) => ['yes', 'no'].includes(x), 'Choose yes or no'),
    requiresReferral: z.string().refine((x) => ['yes', 'no'].includes(x), 'Choose yes or no'),
    // Step 5
    fullName: required('Enter your full name', 120).pipe(z.string().min(2, 'Enter your full name')),
    identityKind: z.enum(['NATIONAL_ID', 'PASSPORT', 'REFUGEE_ID'], 'Choose the identity document'),
    identityNumber: required('Enter the number on the identity card', 40),
    adminEmail: email('Enter your email'),
    adminPhone: required('Enter your phone number', 40).pipe(z.string().min(7, 'Enter a valid phone number')),
    password: z.string().min(8, 'Use at least 8 characters').max(128).regex(/[A-Za-z]/, 'Include at least one letter').regex(/\d/, 'Include at least one number'),
    confirm: z.string().min(1, 'Confirm your password'),
  })
  .superRefine((v, ctx) => {
    const need = (field: keyof typeof v, message: string) => { if (!String(v[field] ?? '').trim()) ctx.addIssue({ code: 'custom', path: [field], message }); };
    const notPast = (field: 'permitExpiry' | 'licenceExpiry', message: string) => { const d = v[field]; if (d && d < today()) ctx.addIssue({ code: 'custom', path: [field], message }); };
    if (v.type === 'NGO') {
      if (v.ngoOrigin === 'FOREIGN') {
        need('countryOfIncorporation', 'Enter the country of incorporation');
        need('foreignRegistrationNumber', 'Enter the foreign registration number');
      } else {
        need('ursbNumber', 'Enter the URSB registration number');
      }
      need('permitIssueDate', 'Enter the permit issue date');
      need('ngoBureauNumber', 'Enter the NGO Bureau registration number');
      need('permitNumber', 'Enter the permit of operation number');
      need('permitExpiry', 'Enter the permit expiry date');
      notPast('permitExpiry', 'This permit has expired. Renew it before registering.');
    } else if (v.type === 'CBO') {
      need('cboRegistrationNumber', 'Enter the CBO registration number');
      need('registrationDistrict', 'Choose the district of registration');
      need('subcounty', 'Enter the subcounty');
      need('issuingAuthority', 'Enter the issuing district authority');
      if (v.permitNumber) { need('permitIssueDate', 'Enter the Form L1 issue date'); need('permitExpiry', 'Enter the Form L1 expiry date'); }
    } else if (v.type === 'REHABILITATION_CENTRE') {
      need('legalRegistrationNumber', 'Enter the legal registration number');
      need('licenceType', 'Name the operating licence or facility approval');
      need('licensingAuthority', 'Name the licensing authority');
      need('licenceNumber', 'Enter the licence number');
      need('licenceIssueDate', 'Enter the licence issue date');
      need('licenceExpiry', 'Enter the licence expiry date');
      notPast('licenceExpiry', 'This licence has expired. Renew it before registering.');
    }
    for (const c of v.categories) {
      if (!v.services.some((s) => s.category === c)) ctx.addIssue({ code: 'custom', path: ['categories'], message: `Add at least one service under ${serviceCategory(c).label}` });
    }
    const identity = v.identityNumber.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const identityOk = v.identityKind === 'NATIONAL_ID' ? /^[A-Z0-9]{14}$/.test(identity) : /^[A-Z0-9]{6,20}$/.test(identity);
    if (v.identityKind && v.identityNumber.trim() && !identityOk) {
      ctx.addIssue({ code: 'custom', path: ['identityNumber'], message: v.identityKind === 'NATIONAL_ID' ? 'A national ID number is 14 letters and numbers' : 'Enter the number as it appears on the document' });
    }
    if (v.password !== v.confirm) ctx.addIssue({ code: 'custom', path: ['confirm'], message: 'Passwords do not match' });
  });
type Values = z.infer<typeof schema>;

const STEPS: { title: string; short: string; fields: FieldPath<Values>[] }[] = [
  { title: 'Organisation type and identity', short: 'Identity', fields: ['type', 'name', 'description', 'email', 'phone', 'district', 'address', 'latitude', 'longitude', 'website'] },
  { title: 'Official registration details', short: 'Registration', fields: ['ngoOrigin', 'countryOfIncorporation', 'foreignRegistrationNumber', 'subcounty', 'issuingAuthority', 'legalEntityType', 'certificateIssueDate', 'permitIssueDate', 'licenceIssueDate', 'ursbNumber', 'ngoBureauNumber', 'certificateNumber', 'permitNumber', 'permitExpiry', 'cboRegistrationNumber', 'registrationDistrict', 'legalRegistrationNumber', 'licenceType', 'licensingAuthority', 'licenceNumber', 'licenceExpiry'] },
  { title: 'Services provided', short: 'Services', fields: ['categories', 'services'] },
  { title: 'Service delivery', short: 'Delivery', fields: ['districtsServed', 'communitiesServed', 'operatingHours', 'availability', 'capacity', 'locationVisibility', 'acceptsPublicEnquiries', 'requiresReferral'] },
  { title: 'Account administrator', short: 'Account', fields: ['fullName', 'identityKind', 'identityNumber', 'adminEmail', 'adminPhone', 'password', 'confirm'] },
  { title: 'Review and submit', short: 'Review', fields: [] },
];

/** Where the API reports each field, mapped to this form. */
const SERVER_FIELDS: Record<string, string> = {
  'organization.type': 'type', 'organization.name': 'name', 'organization.description': 'description', 'organization.email': 'email',
  'organization.phone': 'phone', 'organization.district': 'district', 'organization.address': 'address', 'organization.website': 'website',
  'organization.districtsServed': 'districtsServed', 'organization.location.latitude': 'latitude', 'organization.location.longitude': 'longitude',
  'organization.location.visibility': 'locationVisibility', 'organization.delivery.operatingHours': 'operatingHours',
  'contact.fullName': 'fullName', 'contact.email': 'adminEmail', 'contact.phone': 'adminPhone', 'contact.password': 'password',
  'contact.identityKind': 'identityKind', 'contact.identityNumber': 'identityNumber',
};
const REGISTRATION_FIELD = /^organization\.registration\.(\w+)$/;
const SERVICE_FIELD = /^organization\.services\.(\d+)\.(\w+)$/;
function mapServerField(path: string): string | undefined {
  if (SERVER_FIELDS[path]) return SERVER_FIELDS[path];
  const reg = REGISTRATION_FIELD.exec(path);
  if (reg) return reg[1];
  const svc = SERVICE_FIELD.exec(path);
  if (svc) return `services.${svc[1]}.${svc[2] === 'availableCapacity' ? 'capacity' : svc[2]}`;
  return undefined;
}
const REVIEW_STEP = STEPS.length - 1;

const stepOf = (field: string) => {
  const root = field.split('.')[0] as FieldPath<Values>;
  return Math.max(0, STEPS.findIndex((s) => s.fields.includes(root)));
};

const toCount = (v: string) => (v.trim() === '' ? undefined : Number(v));
const opt = (v: string) => v.trim() || undefined;

function toRequest(x: Values): OrganisationRegistrationRequest {
  const registration: RegistrationDetailsInput =
    x.type === 'NGO' ? { kind: 'NGO', origin: x.ngoOrigin, countryOfIncorporation: x.ngoOrigin === 'FOREIGN' ? opt(x.countryOfIncorporation) : undefined, foreignRegistrationNumber: x.ngoOrigin === 'FOREIGN' ? opt(x.foreignRegistrationNumber) : undefined, ursbNumber: x.ngoOrigin === 'FOREIGN' ? undefined : opt(x.ursbNumber), legalEntityType: opt(x.legalEntityType), issuingAuthority: opt(x.issuingAuthority), permitIssueDate: opt(x.permitIssueDate), ngoBureauNumber: x.ngoBureauNumber, certificateNumber: opt(x.certificateNumber), permitNumber: x.permitNumber, permitExpiry: x.permitExpiry }
      : x.type === 'CBO' ? { kind: 'CBO', cboRegistrationNumber: x.cboRegistrationNumber, registrationDistrict: x.registrationDistrict, issuingAuthority: opt(x.issuingAuthority), certificateIssueDate: opt(x.certificateIssueDate), certificateNumber: opt(x.certificateNumber), permitNumber: opt(x.permitNumber), permitIssueDate: opt(x.permitIssueDate), permitExpiry: opt(x.permitExpiry) }
        : { kind: 'REHABILITATION_CENTRE', legalRegistrationNumber: x.legalRegistrationNumber, licenceType: x.licenceType, licensingAuthority: x.licensingAuthority, licenceNumber: x.licenceNumber, licenceIssueDate: opt(x.licenceIssueDate), licenceExpiry: opt(x.licenceExpiry) };
  // Only services under a category that is still selected are sent.
  const services = x.services.filter((s) => x.categories.includes(s.category)).map((s) => ({
    category: s.category as ServiceCategoryKey, name: s.name, description: s.description, assistanceType: s.assistanceType, eligibility: s.eligibility,
    districtsServed: s.districtsServed, targetBeneficiaries: s.targetBeneficiaries, availability: s.availability as ServiceAvailability,
    availableCapacity: toCount(s.capacity), referralRequirements: opt(s.referralRequirements), applicationInstructions: s.applicationInstructions,
  }));
  const capacity = toCount(x.capacity);
  return {
    organization: {
      type: x.type, name: x.name, description: x.description, email: x.email, phone: x.phone, district: x.district, address: x.address,
      location: { latitude: Number(x.latitude), longitude: Number(x.longitude), visibility: x.locationVisibility as LocationVisibility },
      website: opt(x.website),
      subcounty: x.type === 'CBO' ? opt(x.subcounty) : undefined,
      registrationNumber: x.type === 'NGO' ? x.ngoBureauNumber : x.type === 'CBO' ? x.cboRegistrationNumber : x.legalRegistrationNumber,
      districtsServed: [...new Set([...x.districtsServed, ...services.flatMap((s) => s.districtsServed)])].sort(),
      availableCapacity: capacity,
      registration,
      services,
      delivery: {
        districtsServed: x.districtsServed, communitiesServed: opt(x.communitiesServed), operatingHours: x.operatingHours,
        availability: x.availability as ServiceAvailability, availableCapacity: capacity,
        acceptsPublicEnquiries: x.acceptsPublicEnquiries === 'yes', requiresReferral: x.requiresReferral === 'yes',
      },
    },
    contact: { fullName: x.fullName, email: x.adminEmail, phone: x.adminPhone, password: x.password, identityKind: x.identityKind, identityNumber: x.identityNumber },
  };
}

const ASIDE = (
  <ol className="space-y-5">
    {[
      ['Register', 'Tell us who you are, how you are registered and the services you provide.'],
      ['Verification', 'A Mirembe administrator checks your registration details and documents.'],
      ['Be found', 'Once verified, your services appear in Find Support and you can start working.'],
    ].map(([t, d], i) => (
      <li key={t} className="flex gap-4">
        <span className="tabular grid size-8 shrink-0 place-items-center rounded-full bg-white/10 text-sm font-semibold text-brand-200 ring-1 ring-white/15">{i + 1}</span>
        <span><span className="block font-semibold text-white">{t}</span><span className="text-sm text-mist-100/70">{d}</span></span>
      </li>
    ))}
  </ol>
);

export function RegisterPage() {
  const [params] = useSearchParams();
  const presetType = params.get('type');
  const [step, setStep] = useState(0);
  const [editingReview, setEditingReview] = useState(false);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const stepContent = useRef<HTMLDivElement>(null);

  useEffect(() => {
    stepContent.current?.scrollTo({ top: 0 });
    stepHeading.current?.focus({ preventScroll: true });
  }, [step]);
  const [done, setDone] = useState<{ response: OrganisationRegistrationResponse; email: string; sent: number } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [removing, setRemoving] = useState<ServiceCategoryKey | null>(null);

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    defaultValues: {
      type: isOrganisationType(presetType) ? presetType : undefined,
      name: '', description: '', email: '', phone: '', district: '', address: '', latitude: '', longitude: '', website: '',
      subcounty: '', issuingAuthority: '', legalEntityType: '', certificateIssueDate: '', permitIssueDate: '', licenceIssueDate: '',
      ngoOrigin: 'UGANDAN', countryOfIncorporation: '', foreignRegistrationNumber: '',
      ursbNumber: '', ngoBureauNumber: '', certificateNumber: '', permitNumber: '', permitExpiry: '', cboRegistrationNumber: '', registrationDistrict: '',
      legalRegistrationNumber: '', licenceType: '', licensingAuthority: '', licenceNumber: '', licenceExpiry: '',
      categories: [], services: [],
      districtsServed: [], communitiesServed: '', operatingHours: '', availability: '', capacity: '', locationVisibility: '', acceptsPublicEnquiries: '', requiresReferral: '',
      fullName: '', identityKind: 'NATIONAL_ID', identityNumber: '', adminEmail: '', adminPhone: '', password: '', confirm: '',
    },
  });
  const services = useFieldArray({ control: form.control, name: 'services' });
  const v = form.watch();

  const register = useActionMutation({
    mutationFn: (x: Values) => authService.register(toRequest(x)),
    onSuccess: (response, x) => setDone({ response, email: x.adminEmail, sent: toRequest(x).organization.services.length }),
    onError: (err) => {
      if (err instanceof ApiError && err.fieldErrors['organization.type'] && form.getValues('type') === 'REHABILITATION_CENTRE') {
        setFormError('This Mirembe server does not accept rehabilitation centre registrations yet. Nothing was saved. Please try again later or contact the Mirembe team.');
        return true;
      }
      const mapped = err instanceof ApiError ? Object.fromEntries(Object.keys(err.fieldErrors).map((k) => [k, mapServerField(k) ?? k])) : {};
      if (applyServerErrors(form, err, mapped)) {
        const first = Object.values(mapped).find((field) => STEPS.some((item) => item.fields.includes(field.split('.')[0] as FieldPath<Values>)));
        if (first) {
          setEditingReview(true);
          setStep(stepOf(first));
        }
        setFormError(null);
      } else {
        setFormError(errorMessage(err));
      }
      return true;
    },
  });

  // Shelters, rehabilitation centres and similar services default to showing only the general area.
  const sensitive = v.type === 'REHABILITATION_CENTRE' || v.categories.some((c) => SENSITIVE_CATEGORIES.includes(c));
  useEffect(() => {
    if (step === 3 && !form.getValues('locationVisibility')) form.setValue('locationVisibility', sensitive ? 'APPROXIMATE' : 'EXACT');
  }, [step, sensitive, form]);

  // ----- services step -----
  const counts = useMemo(() => {
    const c: Partial<Record<ServiceCategoryKey, number>> = {};
    for (const s of v.services) c[s.category as ServiceCategoryKey] = (c[s.category as ServiceCategoryKey] ?? 0) + 1;
    return c;
  }, [v.services]);
  const addService = (category: ServiceCategoryKey) => services.append(emptyService(category), { shouldFocus: true });
  const dropCategory = (category: ServiceCategoryKey) => {
    const indexes = form.getValues('services').map((s, i) => (s.category === category ? i : -1)).filter((i) => i >= 0);
    services.remove(indexes);
    form.setValue('categories', form.getValues('categories').filter((c) => c !== category), { shouldValidate: form.formState.isSubmitted });
  };
  const toggleCategory = (category: ServiceCategoryKey) => {
    const selected = form.getValues('categories');
    if (!selected.includes(category)) {
      // Add the first service before validating, so the new category is never reported as empty.
      addService(category);
      form.setValue('categories', [...selected, category], { shouldValidate: true });
      return;
    }
    const filled = form.getValues('services').some((s) => s.category === category && (s.name.trim() || s.description.trim()));
    if (filled) setRemoving(category);
    else dropCategory(category);
  };

  const next = async () => {
    const fields = STEPS[step]!.fields;
    if (await form.trigger(fields, { shouldFocus: true })) {
      setStep(editingReview ? REVIEW_STEP : step + 1);
      setEditingReview(false);
      return;
    }
    // Mark the step's fields as touched so each error clears as soon as the input is valid,
    // instead of on blur (which shifts the layout under the next click).
    for (const f of fields) form.setValue(f, form.getValues(f), { shouldTouch: true });
  };
  const back = () => {
    setStep(editingReview ? REVIEW_STEP : step - 1);
    setEditingReview(false);
  };
  const editStep = (target: number) => {
    setEditingReview(true);
    setStep(target);
  };
  const submit = form.handleSubmit((x) => { setFormError(null); register.mutate(x); }, (errors) => editStep(stepOf(Object.keys(errors)[0] ?? '')));

  if (done) return <Registered done={done} />;

  const type = v.type ? organisationType(v.type) : null;
  return (
    <main className="flex h-dvh flex-col overflow-hidden bg-[#fcfaf7]">
      <header className="shrink-0 border-b border-mist-300 bg-white px-4 sm:px-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 sm:py-3">
          <Logo />
          <div className="flex items-center gap-4 text-sm">
            <Link to="/" className="hidden items-center gap-1.5 text-ink-muted hover:text-brand-800 sm:inline-flex"><ArrowLeft aria-hidden="true" className="size-4" /> Back to site</Link>
            <Link to="/login" className="inline-flex min-h-10 items-center font-semibold text-brand-700 hover:underline">Sign in</Link>
          </div>
        </div>
      </header>

      <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col md:flex-row md:gap-5 md:px-6 md:py-4 lg:gap-7 lg:px-8">
        <aside className="shrink-0 border-b border-mist-300 px-4 py-3 md:relative md:isolate md:flex md:w-56 md:flex-col md:overflow-hidden md:rounded-2xl md:border-0 md:bg-brand-600 md:px-4 md:py-5 lg:w-64">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 hidden overflow-hidden md:block">
            <img src="/images/login-heart-and-palms.jpg" alt="" className="absolute bottom-0 hidden w-full opacity-90 md:[@media(min-height:650px)]:block" />
            <div className="absolute inset-0 bg-linear-to-b from-brand-600 from-45% via-brand-600/65 via-68% to-brand-600/0 to-88%" />
          </div>
          <h1 className="text-base font-semibold tracking-tight text-ink md:mb-5 md:text-xl md:leading-snug md:text-white">Register your organisation</h1>
          <ol className="mt-2 grid grid-cols-6 gap-1.5 md:mt-0 md:flex md:flex-col md:gap-1" aria-label="Registration steps">
            {STEPS.map((item, i) => (
              <li key={item.title} aria-current={i === step ? 'step' : undefined} className={cn('rounded-lg md:flex md:items-center md:gap-3 md:px-3 md:py-2', i === step && 'md:bg-white/15 md:ring-1 md:ring-white/15')}>
                <span aria-hidden="true" className={cn('block h-1.5 rounded-full md:grid md:size-7 md:shrink-0 md:place-items-center md:text-xs md:font-semibold', i < step ? 'bg-brand-700 text-white md:bg-white/20' : i === step ? 'bg-brand-700 text-white md:bg-[#ffdab5] md:text-[#301a45]' : 'bg-mist-300 text-ink-muted md:bg-white/10 md:text-white/75')}>
                  <span className="hidden md:inline">{i === step || i > step ? i + 1 : <Check className="size-4" />}</span>
                </span>
                <span className={cn('sr-only text-sm md:not-sr-only', i === step ? 'font-semibold text-brand-800 md:text-white' : 'text-ink-muted md:text-white/80')}>{item.short}</span>
              </li>
            ))}
          </ol>
        </aside>

        <Form {...form}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (register.isPending || form.formState.isValidating) return;
              if (step === REVIEW_STEP) void submit();
              else void next();
            }}
            noValidate
            className="flex min-h-0 min-w-0 flex-1 flex-col md:overflow-hidden md:rounded-2xl md:border md:border-mist-300 md:bg-white md:shadow-sm"
          >
            <div className="shrink-0 border-b border-mist-300 bg-linear-to-r from-brand-50 to-[#fffaf4] px-4 py-2.5 sm:px-6 md:py-4">
              <p className="text-xs font-semibold text-brand-700">Step {step + 1} of {STEPS.length}</p>
              <h2 ref={stepHeading} tabIndex={-1} className="mt-0.5 text-lg font-semibold leading-tight tracking-tight text-ink sm:text-xl">{STEPS[step]!.title}</h2>
            </div>

            <div ref={stepContent} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
              <div key={step} className="space-y-5 motion-safe:animate-fade-up">
                {formError && <p role="alert" className="flex items-start gap-2.5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-100"><AlertCircle className="mt-0.5 size-4 shrink-0" />{formError}</p>}
                {step === 0 && (
                  <>
                    <FormField control={form.control} name="type" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Organisation type</FormLabel>
                        <div role="radiogroup" aria-label="Organisation type" className="grid gap-3 sm:grid-cols-3">
                          {ORGANISATION_TYPES.map((t) => {
                            const on = field.value === t.value;
                            return (
                              <button key={t.value} type="button" role="radio" aria-checked={on} onClick={() => field.onChange(t.value)}
                                className={cn('group relative flex flex-col items-start rounded-xl border p-3 text-left motion-safe:transition-colors sm:p-4', on ? 'border-brand-400 bg-brand-50 ring-2 ring-brand-500/15' : 'border-mist-300 bg-[#fcfaf7] hover:border-brand-300 hover:bg-brand-50/60')}>
                                {on && <Check className="absolute top-3.5 right-3.5 size-4 text-brand-600" />}
                                <span className={cn('grid size-8 place-items-center rounded-lg', on ? 'bg-brand-600 text-white' : 'bg-brand-50 text-brand-600')}><t.icon className="size-5" /></span>
                                <span className="mt-2 block text-sm font-semibold text-ink">{t.short === 'Rehabilitation centre' ? 'Rehabilitation centre' : t.short}</span>
                                <span className="mt-1 block text-xs leading-relaxed text-ink-muted">{t.description}</span>
                              </button>
                            );
                          })}
                        </div>
                            <FormMessage />
                      </FormItem>
                    )} />
                    <TextField control={form.control} name="name" label="Registered organisation name" autoComplete="organization" description="Exactly as it appears on your registration certificate." />
                    <TextareaField control={form.control} name="description" label="Description" rows={4} maxLength={2000} placeholder="What your organisation does, for whom, and where." />
                    <div className="grid gap-4 sm:grid-cols-2">
                      <TextField control={form.control} name="email" label="Official email" type="email" />
                      <TextField control={form.control} name="phone" label="Phone number" type="tel" autoComplete="tel" placeholder="+256 …" />
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <DistrictField control={form.control} name="district" label="District" />
                      <TextField control={form.control} name="website" label="Website" optional placeholder="www.example.org" />
                    </div>
                    <TextField control={form.control} name="address" label="Physical address" autoComplete="street-address" />
                    <fieldset className="space-y-4 rounded-2xl border border-mist-300 bg-white p-4 sm:p-5">
                      <legend className="px-1 text-sm font-semibold text-ink"><MapPin className="mr-1 inline size-4 text-brand-500" />Location on the map</legend>
                      <p className="text-sm text-ink-muted">Place your office or facility on the map so people can find you. In step 4 you can choose to show only the general area.</p>
                      <Suspense fallback={<div className="h-80 animate-pulse rounded-2xl bg-mist-200" />}>
                        <LocationPicker
                          address={v.address}
                          district={v.district}
                          type={v.type}
                          value={coords(v.latitude, v.longitude)}
                          onChange={(p) => {
                            form.setValue('latitude', String(p.latitude), { shouldValidate: true, shouldTouch: true });
                            form.setValue('longitude', String(p.longitude), { shouldValidate: true, shouldTouch: true });
                          }}
                        />
                      </Suspense>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <TextField control={form.control} name="latitude" label="Latitude" inputMode="decimal" placeholder="e.g. 2.7746" />
                        <TextField control={form.control} name="longitude" label="Longitude" inputMode="decimal" placeholder="e.g. 32.2990" />
                      </div>
                    </fieldset>
                  </>
                )}

                {step === 1 && (
                  <>
                    <Note>Enter the numbers exactly as they appear on your documents. After registering you will be asked to add copies of the documents themselves, which an administrator checks before approving you.</Note>
                    {v.type === 'NGO' && (
                      <>
                        <SelectField control={form.control} name="ngoOrigin" label="Where the organisation was incorporated" options={[{ value: 'UGANDAN', label: 'Uganda' }, { value: 'FOREIGN', label: 'Another country' }]} />
                        {v.ngoOrigin === 'FOREIGN' ? (
                          <div className="grid gap-4 sm:grid-cols-2">
                            <TextField control={form.control} name="countryOfIncorporation" label="Country of incorporation" />
                            <TextField control={form.control} name="foreignRegistrationNumber" label="Foreign registration number" />
                          </div>
                        ) : (
                          <TextField control={form.control} name="ursbNumber" label="URSB registration number" description="Use the number shown on your incorporation record. A URSB number alone does not authorise the organisation to operate." />
                        )}
                        <div className="grid gap-4 sm:grid-cols-2">
                          <TextField control={form.control} name="ngoBureauNumber" label="NGO Bureau registration number" />
                        </div>
                        {v.ngoOrigin !== 'FOREIGN' && <UrsbLookupNotice name={v.name} registrationNumber={v.ursbNumber} />}
                        <TextField control={form.control} name="legalEntityType" label="URSB legal entity type" optional />
                        <TextField control={form.control} name="certificateNumber" label="NGO Bureau certificate number" optional />
                        <TextField control={form.control} name="issuingAuthority" label="NGO Bureau issuing authority" optional />
                        <TextField control={form.control} name="permitIssueDate" label="Permit issue date" type="date" />
                        <div className="grid gap-4 sm:grid-cols-2">
                          <TextField control={form.control} name="permitNumber" label="Permit of Operation number" />
                          <TextField control={form.control} name="permitExpiry" label="Permit expiry date" type="date" min={today()} />
                        </div>
                      </>
                    )}
                    {v.type === 'CBO' && (
                      <>
                        <div className="grid gap-4 sm:grid-cols-2">
                          <TextField control={form.control} name="cboRegistrationNumber" label="CBO registration number" />
                          <DistrictField control={form.control} name="registrationDistrict" label="District of registration" />
                          <TextField control={form.control} name="subcounty" label="Subcounty" />
                          <TextField control={form.control} name="issuingAuthority" label="Issuing district authority" />
                        </div>
                        <div className="grid gap-4 sm:grid-cols-2">
                          <TextField control={form.control} name="certificateNumber" label="Form L certificate number" optional />
                          <TextField control={form.control} name="certificateIssueDate" label="Form L issue date" type="date" optional />
                          <TextField control={form.control} name="permitNumber" label="Form L1 permit number" optional description="Where applicable. The reviewer confirms this with the district." />
                          <TextField control={form.control} name="permitIssueDate" label="Form L1 issue date" type="date" optional={!v.permitNumber} />
                          <TextField control={form.control} name="permitExpiry" label="Form L1 expiry date" type="date" optional={!v.permitNumber} min={today()} />
                        </div>
                      </>
                    )}
                    {v.type === 'REHABILITATION_CENTRE' && (
                      <>
                        <p className="text-sm text-ink-muted">Rehabilitation centres are registered by their facility licence. You do not need an NGO Bureau number unless your centre is also registered as an NGO.</p>
                        <TextField control={form.control} name="legalRegistrationNumber" label="Legal registration number" description="The registration number of the legal entity that runs the centre (company, NGO, trust or other)." />
                        <TextField control={form.control} name="licenceType" label="Operating licence or facility approval" placeholder="e.g. Health facility operating licence" />
                        <div className="grid gap-4 sm:grid-cols-2">
                          <TextField control={form.control} name="licensingAuthority" label="Licensing authority" description="The body that issued the licence." />
                          <TextField control={form.control} name="licenceNumber" label="Licence number" />
                        </div>
                        <div className="grid gap-4 sm:grid-cols-2"><TextField control={form.control} name="licenceIssueDate" label="Licence issue date" type="date" /><TextField control={form.control} name="licenceExpiry" label="Licence expiry date" type="date" min={today()} /></div>
                      </>
                    )}
                  </>
                )}

                {step === 2 && (
                  <>
                    <FormField control={form.control} name="categories" render={({ fieldState }) => (
                      <FormItem>
                        <FormLabel>Which services does your organisation provide?</FormLabel>
                        <FormDescription>Select every category you genuinely provide, and only those. You will be listed in Find Support under each one.</FormDescription>
                        <MultiServiceSelector selected={v.categories as ServiceCategoryKey[]} counts={counts} onToggle={toggleCategory} invalid={!!fieldState.error} />
                        <FormMessage />
                      </FormItem>
                    )} />
                    {(v.categories as ServiceCategoryKey[]).map((category) => {
                      const c = serviceCategory(category);
                      const items = services.fields.map((f, index) => ({ f, index })).filter(({ f }) => f.category === category);
                      return (
                        <section key={category} className="rounded-2xl bg-mist-200/60 p-4 ring-1 ring-mist-300 sm:p-5">
                          <div className="mb-4 flex items-center gap-3">
                            <span className="grid size-9 place-items-center rounded-lg bg-brand-600 text-white"><c.icon className="size-4.5" /></span>
                            <div className="min-w-0 flex-1"><h3 className="font-semibold text-ink">{c.label}</h3><p className="text-xs text-ink-subtle">Describe each service you offer in this category.</p></div>
                          </div>
                          <div className="space-y-4">
                            {items.map(({ f, index }, n) => (
                              <ServiceRegistrationForm key={f.id} control={form.control} prefix={`services.${index}`} number={n + 1} onRemove={items.length > 1 ? () => services.remove(index) : undefined} />
                            ))}
                          </div>
                          <Button type="button" variant="outline" size="sm" className="mt-4" onClick={() => addService(category)}><Plus /> Add another {c.short.toLowerCase()} service</Button>
                        </section>
                      );
                    })}
                  </>
                )}

                {step === 3 && (
                  <>
                    <DistrictsMultiField control={form.control} name="districtsServed" label="Districts served" description="People searching these districts will find you." />
                    <TextareaField control={form.control} name="communitiesServed" label="Communities served" optional rows={2} maxLength={500} placeholder="e.g. Bardege and Layibi divisions, Gulu city" />
                    <div className="grid gap-4 sm:grid-cols-2">
                      <TextField control={form.control} name="operatingHours" label="Operating hours" placeholder="e.g. Mon–Fri, 8:00–17:00" />
                      <SelectField control={form.control} name="availability" label="Availability" options={AVAILABILITY.map((a) => ({ value: a.value, label: a.label }))} />
                    </div>
                    <TextField control={form.control} name="capacity" label="Capacity" optional inputMode="numeric" placeholder="How many more people you can support now" className="sm:max-w-[50%]" />
                    <FormField control={form.control} name="locationVisibility" render={({ field }) => (
                      <FormItem>
                        <FormLabel>How should your location appear on the public map?</FormLabel>
                        <div role="radiogroup" aria-label="Location on the public map" className="grid gap-2 sm:grid-cols-2">
                          {([
                            ['EXACT', 'Exact location', 'A pin at your office or facility, so people can find you.'],
                            ['APPROXIMATE', 'General area only', 'A shaded area around your location. Your address is not shown on the map.'],
                          ] as const).map(([value, label, hint]) => (
                            <button key={value} type="button" role="radio" aria-checked={field.value === value} onClick={() => field.onChange(value)}
                              className={cn('rounded-xl border bg-white p-4 text-left transition-all', field.value === value ? 'border-brand-500 ring-4 ring-brand-500/10' : 'border-mist-300 hover:border-brand-200')}>
                              <span className="flex items-center justify-between font-semibold text-ink">{label}{field.value === value && <Check className="size-4 text-brand-600" />}</span>
                              <span className="mt-1 block text-sm text-ink-muted">{hint}</span>
                            </button>
                          ))}
                        </div>
                        {sensitive && <FormDescription className="text-amber-800">Recommended: general area only. Shelters, rehabilitation centres and child or family protection services should not reveal where the people they support stay.</FormDescription>}
                        <FormMessage />
                      </FormItem>
                    )} />
                    <YesNoField control={form.control} name="acceptsPublicEnquiries" label="Do you accept enquiries directly from the public?" hint="If yes, people who find you can contact you directly." />
                    <YesNoField control={form.control} name="requiresReferral" label="Do people need a referral from another organisation?" hint="For example from a CBO, health centre or local leader." />
                  </>
                )}

                {step === 4 && (
                  <>
                    <p className="text-sm text-ink-muted">This person manages the organisation’s Mirembe account. The identity number is kept for the administrator, who compares it with the card. It is not looked up in a national registry, and the same number cannot open a second account.</p>
                    <TextField control={form.control} name="fullName" label="Full name, as on the identity card" autoComplete="name" />
                    <div className="grid gap-4 sm:grid-cols-2">
                      <SelectField control={form.control} name="identityKind" label="Identity document" options={[{ value: 'NATIONAL_ID', label: 'National ID' }, { value: 'PASSPORT', label: 'Passport' }, { value: 'REFUGEE_ID', label: 'Refugee ID' }]} />
                      <TextField control={form.control} name="identityNumber" label="Identity number" autoComplete="off" description="National ID numbers are 14 letters and numbers." />
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <TextField control={form.control} name="adminEmail" label="Email" type="email" autoComplete="email" description="You will sign in with this email." />
                      <TextField control={form.control} name="adminPhone" label="Phone number" type="tel" autoComplete="tel" />
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <PasswordField form={form} name="password" label="Password" show={showPassword} onToggle={() => setShowPassword((s) => !s)} description="8+ characters, with a letter and a number." />
                      <PasswordField form={form} name="confirm" label="Confirm password" show={showPassword} onToggle={() => setShowPassword((s) => !s)} />
                    </div>
                    <PasswordStrength value={v.password} />
                  </>
                )}

                {step === REVIEW_STEP && <ReviewStep v={v} type={type?.label ?? ''} goTo={editStep} />}
              </div>
            </div>

            <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-mist-300 bg-white px-4 py-3 sm:px-6">
              {step > 0 && !editingReview && <Button type="button" variant="outline" onClick={back} disabled={register.isPending}><ArrowLeft /> Back</Button>}
              <Button type="submit" className="min-w-36 flex-1 sm:flex-none" disabled={register.isPending || form.formState.isValidating}>
                {register.isPending ? <><Loader2 className="motion-safe:animate-spin" /> Submitting registration…</>
                  : step === REVIEW_STEP ? <><FileText /> Submit registration</>
                    : editingReview || step === REVIEW_STEP - 1 ? <>Review details <ArrowRight /></>
                      : <>Continue <ArrowRight /></>}
              </Button>
            </footer>
          </form>
        </Form>
      </div>

      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={removing ? `Remove ${serviceCategory(removing).label}?` : ''}
        description="The services you described in this category will be removed from the form."
        confirmLabel="Remove category"
        tone="destructive"
        onConfirm={() => { if (removing) dropCategory(removing); setRemoving(null); }}
      />
    </main>
  );
}

// ---------------- Pieces ----------------

/** The picker's value, when both form fields hold valid numbers. */
function UrsbLookupNotice({ name, registrationNumber }: { name: string; registrationNumber: string }) {
  const [state, setState] = useState<'idle' | 'waiting' | 'manual' | 'failed'>('idle');
  async function check() {
    setState('waiting');
    try {
      await api.post('/organizations/ursb-lookup', { name, registrationNumber });
      setState('manual');
    } catch { setState('failed'); }
  }
  return <div className="flex flex-wrap items-center gap-3 rounded-lg bg-brand-50 p-3 text-sm text-ink-muted">
    <Button type="button" variant="outline" size="sm" disabled={registrationNumber.trim().length < 2 || name.trim().length < 3 || state === 'waiting'} onClick={() => void check()}>Check URSB lookup</Button>
    <a href="https://eregistry.ursb.go.ug/search" target="_blank" rel="noreferrer" className="font-semibold text-brand-700 hover:underline">Official URSB search</a>
    <p role="status" className="basis-full">{state === 'manual' ? 'Manual confirmation required. A reviewer will check the official registry after registration. Confirm the matching result in Verification.' :
      state === 'failed' ? 'Lookup instructions are temporarily unavailable. Continue registration and request the check after signing in.' :
      'An authorised reviewer checks the official registry.'}</p>
  </div>;
}

function coords(lat: string, lng: string) {
  const latitude = Number(lat);
  const longitude = Number(lng);
  return lat.trim() && lng.trim() && Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : null;
}

function Note({ children }: { children: ReactNode }) {
  return <p className="flex gap-2.5 rounded-xl bg-brand-50 p-4 text-sm text-ink ring-1 ring-brand-100"><Info className="mt-0.5 size-4 shrink-0 text-brand-600" /><span>{children}</span></p>;
}

function YesNoField({ control, name, label, hint }: { control: ReturnType<typeof useForm<Values>>['control']; name: 'acceptsPublicEnquiries' | 'requiresReferral'; label: string; hint: string }) {
  return (
    <FormField control={control} name={name} render={({ field }) => (
      <FormItem>
        <FormLabel>{label}</FormLabel>
        <div role="radiogroup" aria-label={label} className="flex gap-2">
          {(['yes', 'no'] as const).map((o) => (
            <button key={o} type="button" role="radio" aria-checked={field.value === o} onClick={() => field.onChange(o)} onBlur={field.onBlur}
              className={cn('h-10 min-w-24 rounded-lg px-4 text-sm font-medium ring-1 transition-colors', field.value === o ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-ink ring-mist-400 hover:ring-brand-300')}>
              {o === 'yes' ? 'Yes' : 'No'}
            </button>
          ))}
        </div>
        <FormDescription>{hint}</FormDescription>
        <FormMessage />
      </FormItem>
    )} />
  );
}

function PasswordField({ form, name, label, show, onToggle, description }: {
  form: ReturnType<typeof useForm<Values>>; name: 'password' | 'confirm'; label: string; show: boolean; onToggle: () => void; description?: string;
}) {
  return (
    <FormField control={form.control} name={name} render={({ field }) => (
      <FormItem>
        <FormLabel>{label}</FormLabel>
        <div className="relative">
          <FormControl><Input type={show ? 'text' : 'password'} autoComplete="new-password" className="pr-11" {...field} /></FormControl>
          <button type="button" onClick={onToggle} className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-ink-subtle hover:text-brand-700" aria-label={show ? 'Hide passwords' : 'Show passwords'}>
            {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
        {description && <FormDescription>{description}</FormDescription>}
        <FormMessage />
      </FormItem>
    )} />
  );
}

function PasswordStrength({ value }: { value: string }) {
  const checks = [['8+ characters', value.length >= 8], ['A letter', /[A-Za-z]/.test(value)], ['A number', /\d/.test(value)]] as const;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="Password requirements">
      {checks.map(([label, ok]) => (
        <li key={label} className={cn('flex items-center gap-1.5', ok ? 'text-brand-700' : 'text-ink-subtle')}>
          <span className={cn('grid size-4 place-items-center rounded-full', ok ? 'bg-brand-600 text-white' : 'bg-mist-200')}>{ok && <Check className="size-2.5" />}</span>{label}
        </li>
      ))}
    </ul>
  );
}

function ReviewStep({ v, type, goTo }: { v: Values; type: string; goTo: (step: number) => void }) {
  const dash = (x?: string) => x?.trim() || '—';
  const registrationRows: [string, ReactNode][] =
    v.type === 'NGO' ? [['NGO Bureau number', v.ngoBureauNumber], ['URSB number', dash(v.ursbNumber)], ['Certificate number', dash(v.certificateNumber)], ['Permit of Operation', v.permitNumber], ['Permit expires', formatDate(v.permitExpiry)]]
      : v.type === 'CBO' ? [['CBO registration number', v.cboRegistrationNumber], ['District of registration', v.registrationDistrict], ['Certificate number', dash(v.certificateNumber)], ['Permit to Operate', dash(v.permitNumber)]]
        : [['Legal registration number', v.legalRegistrationNumber], ['Licence', v.licenceType], ['Licensing authority', v.licensingAuthority], ['Licence number', v.licenceNumber], ['Licence expires', v.licenceExpiry ? formatDate(v.licenceExpiry) : '—']];
  const services = (v.services as ServiceFormValue[]).filter((s) => v.categories.includes(s.category));
  return (
    <div className="space-y-4">
      <Review title="Organisation information" onEdit={() => goTo(0)} rows={[['Type', type], ['Name', v.name], ['Description', v.description], ['Official email', v.email], ['Phone', v.phone], ['District', v.district], ['Address', v.address], ['Map location', `${v.latitude}, ${v.longitude}`], ['Website', dash(v.website)]]} />
      <Review title="Registration information" onEdit={() => goTo(1)} rows={registrationRows} />
      <section className="rounded-2xl border border-mist-300 bg-white p-5">
        <ReviewHeader title={`Selected services (${services.length})`} onEdit={() => goTo(2)} />
        <ul className="mt-3 space-y-2.5">
          {services.map((s, i) => (
            <li key={i}>
              <details className="rounded-lg border border-mist-300 px-3 py-2 text-sm">
                <summary className="cursor-pointer text-ink">
                  <span className="font-medium">{s.name}</span>
                  <span className="ml-2 inline-block"><CategoryChip category={s.category as ServiceCategoryKey} /></span>
                </summary>
                <ReviewDetails rows={[
                  ['Description', s.description], ['Assistance type', s.assistanceType], ['Eligibility', s.eligibility],
                  ['Districts', s.districtsServed.join(', ')], ['Beneficiaries', s.targetBeneficiaries.join(', ')],
                  ['Availability', availabilityInfo(s.availability).label], ['Places available', dash(s.capacity)],
                  ['How to apply', s.applicationInstructions], ['Referral requirements', dash(s.referralRequirements)],
                ]} />
              </details>
            </li>
          ))}
        </ul>
      </section>
      <Review title="Locations served" onEdit={() => goTo(3)} rows={[
        ['Districts', v.districtsServed.join(', ')], ['Communities', dash(v.communitiesServed)], ['Hours', v.operatingHours], ['Availability', availabilityInfo(v.availability).label],
        ['Capacity', dash(v.capacity)], ['On the public map', v.locationVisibility === 'APPROXIMATE' ? 'General area only' : 'Exact location'], ['Public enquiries', v.acceptsPublicEnquiries === 'yes' ? 'Accepted' : 'Not accepted'], ['Referral needed', v.requiresReferral === 'yes' ? 'Yes' : 'No'],
      ]} />
      <Review title="Contact information" onEdit={() => goTo(4)} rows={[['Administrator', v.fullName], ['Identity', `${v.identityKind === 'PASSPORT' ? 'Passport' : v.identityKind === 'REFUGEE_ID' ? 'Refugee ID' : 'National ID'} ${v.identityNumber}`], ['Sign-in email', v.adminEmail], ['Administrator phone', v.adminPhone]]} />
      <p className="flex gap-2.5 rounded-xl bg-amber-50 p-4 text-sm text-amber-800 ring-1 ring-amber-100">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-amber-600" />
        <span>Your organisation will be <strong>pending verification</strong> until a Mirembe administrator approves it. It will not appear in Find Support, or receive referrals, until then.</span>
      </p>
    </div>
  );
}

function ReviewHeader({ title, onEdit }: { title: string; onEdit: () => void }) {
  return <div className="flex items-center justify-between"><h3 className="text-sm font-semibold text-ink">{title}</h3><Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={onEdit}>Edit</Button></div>;
}

function Review({ title, rows, onEdit }: { title: string; rows: [string, ReactNode][]; onEdit: () => void }) {
  return (
    <section className="rounded-2xl border border-mist-300 bg-white p-5">
      <ReviewHeader title={title} onEdit={onEdit} />
      <ReviewDetails rows={rows} />
    </section>
  );
}

function ReviewDetails({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[minmax(8rem,11rem)_minmax(0,1fr)]">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-ink-subtle">{label}</dt>
          <dd className="wrap-break-word whitespace-pre-line text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}


/** Shown after the API confirms the registration. Reports only what the server confirmed. */
function Registered({ done }: { done: { response: OrganisationRegistrationResponse; email: string; sent: number } }) {
  const org = done.response.organization;
  const saved = org.services;
  const type: DirectoryOrganisationType = org.type;
  return (
    <AuthShell title="Registration received" subtitle={<>Thank you. <strong className="text-ink">{org.name}</strong> is registered and waiting for verification.</>} aside={ASIDE}>
      <div className="rounded-2xl border border-mist-300 bg-white p-6 shadow-card">
        <div className="flex gap-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-100"><Clock className="size-5" /></span>
          <div className="text-sm text-ink-muted">
            <p className="font-semibold text-ink">Status: pending verification</p>
            <p className="mt-1">A Mirembe administrator reviews every {organisationType(type).label.toLowerCase()} before it is listed in Find Support or can work on cases.</p>
          </div>
        </div>
        {saved ? (
          <p className="mt-5 flex gap-2.5 rounded-xl bg-brand-50 p-3.5 text-sm text-ink ring-1 ring-brand-100">
            <Check className="mt-0.5 size-4 shrink-0 text-brand-600" />{saved.length} {saved.length === 1 ? 'service was' : 'services were'} saved to your profile. They become public once you are verified.
          </p>
        ) : done.sent > 0 && (
          <p className="mt-5 flex gap-2.5 rounded-xl bg-amber-50 p-3.5 text-sm text-amber-800 ring-1 ring-amber-100">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-600" />The server did not confirm that your services were saved. After signing in, check your services and add any that are missing.
          </p>
        )}
        <ol className="mt-6 space-y-3 border-t border-mist-200 pt-5 text-sm">
          {[
            <>Sign in with <strong className="text-ink">{done.email}</strong>.</>,
            <>Open <strong className="text-ink">Verification</strong> and add your registration certificate{type === 'REHABILITATION_CENTRE' ? ', operating licence' : type === 'NGO' ? ', permit of operation' : ''} and other supporting documents.</>,
            <>You will be notified when the administrator decides.</>,
          ].map((t, i) => (
            <li key={i} className="flex gap-3"><span className="tabular grid size-6 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700">{i + 1}</span><span className="text-ink-muted">{t}</span></li>
          ))}
        </ol>
      </div>
      <Button asChild size="lg" className="mt-6 w-full"><Link to="/login">Sign in to continue <ArrowRight /></Link></Button>
    </AuthShell>
  );
}
