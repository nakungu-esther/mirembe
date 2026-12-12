import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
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
import { DistrictField, DistrictsMultiField, SelectField, TextareaField, TextField, applyServerErrors } from '@/components/forms/fields';
import { MultiServiceSelector } from '@/components/registration/MultiServiceSelector';
import { ServiceRegistrationForm, emptyService, type ServiceFormValue } from '@/components/registration/ServiceRegistrationForm';
import { CategoryChip } from '@/components/directory/OrganisationCard';
import { AVAILABILITY, ORGANISATION_TYPES, availabilityInfo, isOrganisationType, organisationType, serviceCategory } from '@/constants/directory';
import { authService } from '@/services/authService';
import { ApiError, errorMessage } from '@/services/api';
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
    ursbNumber: text(80), ngoBureauNumber: text(80), certificateNumber: text(80), permitNumber: text(80), permitExpiry: text(10),
    cboRegistrationNumber: text(80), registrationDistrict: text(80),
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
    adminEmail: email('Enter your email'),
    adminPhone: required('Enter your phone number', 40).pipe(z.string().min(7, 'Enter a valid phone number')),
    password: z.string().min(8, 'Use at least 8 characters').max(128).regex(/[A-Za-z]/, 'Include at least one letter').regex(/\d/, 'Include at least one number'),
    confirm: z.string().min(1, 'Confirm your password'),
  })
  .superRefine((v, ctx) => {
    const need = (field: keyof typeof v, message: string) => { if (!String(v[field] ?? '').trim()) ctx.addIssue({ code: 'custom', path: [field], message }); };
    const notPast = (field: 'permitExpiry' | 'licenceExpiry', message: string) => { const d = v[field]; if (d && d < today()) ctx.addIssue({ code: 'custom', path: [field], message }); };
    if (v.type === 'NGO') {
      need('ngoBureauNumber', 'Enter the NGO Bureau registration number');
      need('permitNumber', 'Enter the permit of operation number');
      need('permitExpiry', 'Enter the permit expiry date');
      notPast('permitExpiry', 'This permit has expired. Renew it before registering.');
    } else if (v.type === 'CBO') {
      need('cboRegistrationNumber', 'Enter the CBO registration number');
      need('registrationDistrict', 'Choose the district of registration');
    } else if (v.type === 'REHABILITATION_CENTRE') {
      need('legalRegistrationNumber', 'Enter the legal registration number');
      need('licenceType', 'Name the operating licence or facility approval');
      need('licensingAuthority', 'Name the licensing authority');
      need('licenceNumber', 'Enter the licence number');
      notPast('licenceExpiry', 'This licence has expired. Renew it before registering.');
    }
    for (const c of v.categories) {
      if (!v.services.some((s) => s.category === c)) ctx.addIssue({ code: 'custom', path: ['categories'], message: `Add at least one service under ${serviceCategory(c).label}` });
    }
    if (v.password !== v.confirm) ctx.addIssue({ code: 'custom', path: ['confirm'], message: 'Passwords do not match' });
  });
type Values = z.infer<typeof schema>;

const STEPS: { title: string; short: string; fields: FieldPath<Values>[] }[] = [
  { title: 'Organisation type and identity', short: 'Identity', fields: ['type', 'name', 'description', 'email', 'phone', 'district', 'address', 'latitude', 'longitude', 'website'] },
  { title: 'Official registration details', short: 'Registration', fields: ['ursbNumber', 'ngoBureauNumber', 'certificateNumber', 'permitNumber', 'permitExpiry', 'cboRegistrationNumber', 'registrationDistrict', 'legalRegistrationNumber', 'licenceType', 'licensingAuthority', 'licenceNumber', 'licenceExpiry'] },
  { title: 'Services provided', short: 'Services', fields: ['categories', 'services'] },
  { title: 'Service delivery', short: 'Delivery', fields: ['districtsServed', 'communitiesServed', 'operatingHours', 'availability', 'capacity', 'locationVisibility', 'acceptsPublicEnquiries', 'requiresReferral'] },
  { title: 'Account administrator', short: 'Account', fields: ['fullName', 'adminEmail', 'adminPhone', 'password', 'confirm'] },
  { title: 'Review and submit', short: 'Review', fields: [] },
];

/** Where the API reports each field, mapped to this form. */
const SERVER_FIELDS: Record<string, string> = {
  'organization.type': 'type', 'organization.name': 'name', 'organization.description': 'description', 'organization.email': 'email',
  'organization.phone': 'phone', 'organization.district': 'district', 'organization.address': 'address', 'organization.website': 'website',
  'organization.districtsServed': 'districtsServed', 'organization.location.latitude': 'latitude', 'organization.location.longitude': 'longitude',
  'organization.location.visibility': 'locationVisibility', 'organization.delivery.operatingHours': 'operatingHours',
  'contact.fullName': 'fullName', 'contact.email': 'adminEmail', 'contact.phone': 'adminPhone', 'contact.password': 'password',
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
const stepOf = (field: string) => {
  const root = field.split('.')[0] as FieldPath<Values>;
  return Math.max(0, STEPS.findIndex((s) => s.fields.includes(root)));
};

const toCount = (v: string) => (v.trim() === '' ? undefined : Number(v));
const opt = (v: string) => v.trim() || undefined;

function toRequest(x: Values): OrganisationRegistrationRequest {
  const registration: RegistrationDetailsInput =
    x.type === 'NGO' ? { kind: 'NGO', ursbNumber: opt(x.ursbNumber), ngoBureauNumber: x.ngoBureauNumber, certificateNumber: opt(x.certificateNumber), permitNumber: x.permitNumber, permitExpiry: x.permitExpiry }
      : x.type === 'CBO' ? { kind: 'CBO', cboRegistrationNumber: x.cboRegistrationNumber, registrationDistrict: x.registrationDistrict, certificateNumber: opt(x.certificateNumber), permitNumber: opt(x.permitNumber) }
        : { kind: 'REHABILITATION_CENTRE', legalRegistrationNumber: x.legalRegistrationNumber, licenceType: x.licenceType, licensingAuthority: x.licensingAuthority, licenceNumber: x.licenceNumber, licenceExpiry: opt(x.licenceExpiry) };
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
    contact: { fullName: x.fullName, email: x.adminEmail, phone: x.adminPhone, password: x.password },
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
        <span className="tabular grid size-8 shrink-0 place-items-center rounded-full bg-white/10 text-sm font-semibold text-ember-300 ring-1 ring-white/15">{i + 1}</span>
        <span><span className="block font-semibold text-white">{t}</span><span className="text-sm text-cream-100/70">{d}</span></span>
      </li>
    ))}
  </ol>
);

export function RegisterPage() {
  const [params] = useSearchParams();
  const presetType = params.get('type');
  const [step, setStep] = useState(0);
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
      ursbNumber: '', ngoBureauNumber: '', certificateNumber: '', permitNumber: '', permitExpiry: '', cboRegistrationNumber: '', registrationDistrict: '',
      legalRegistrationNumber: '', licenceType: '', licensingAuthority: '', licenceNumber: '', licenceExpiry: '',
      categories: [], services: [],
      districtsServed: [], communitiesServed: '', operatingHours: '', availability: '', capacity: '', locationVisibility: '', acceptsPublicEnquiries: '', requiresReferral: '',
      fullName: '', adminEmail: '', adminPhone: '', password: '', confirm: '',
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
        const first = Object.keys(form.formState.errors)[0];
        if (first) setStep(stepOf(first));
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
      setStep((s) => s + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    // Mark the step's fields as touched so each error clears as soon as the input is valid,
    // instead of on blur (which shifts the layout under the next click).
    for (const f of fields) form.setValue(f, form.getValues(f), { shouldTouch: true });
  };
  const back = () => { setStep((s) => s - 1); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const submit = form.handleSubmit((x) => { setFormError(null); register.mutate(x); }, (errors) => setStep(stepOf(Object.keys(errors)[0] ?? '')));

  if (done) return <Registered done={done} />;

  const type = v.type ? organisationType(v.type) : null;
  return (
    <AuthShell wide title="Register your organisation" subtitle={<>NGOs, community-based organisations and rehabilitation centres. Already registered? <Link to="/login" className="font-semibold text-forest-700 hover:underline">Sign in</Link></>} aside={ASIDE}>
      <ol className="mb-8 grid grid-cols-6 gap-1.5" aria-label="Registration steps">
        {STEPS.map((s, i) => (
          <li key={s.title} aria-current={i === step ? 'step' : undefined}>
            <span className={cn('block h-1.5 rounded-full transition-colors', i < step ? 'bg-forest-600' : i === step ? 'bg-ember-400' : 'bg-cream-300')} />
            <span className={cn('mt-2 hidden text-[11px] font-semibold sm:block', i === step ? 'text-forest-900' : 'text-ink-subtle')}>{s.short}</span>
          </li>
        ))}
      </ol>
      <div className="mb-6">
        <p className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">Step {step + 1} of {STEPS.length}</p>
        <h2 className="mt-1 text-xl font-semibold text-forest-900">{STEPS[step]!.title}</h2>
      </div>

      <Form {...form}>
        <form onSubmit={(e) => { e.preventDefault(); if (step === STEPS.length - 1) void submit(); else void next(); }} noValidate className="space-y-5">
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
                          className={cn('relative rounded-2xl border bg-white p-4 text-left transition-all', on ? 'border-forest-500 ring-4 ring-forest-500/10' : 'border-cream-300 hover:border-forest-200')}>
                          {on && <Check className="absolute top-3.5 right-3.5 size-4 text-forest-600" />}
                          <span className={cn('grid size-10 place-items-center rounded-xl', on ? 'bg-forest-600 text-white' : 'bg-forest-50 text-forest-600')}><t.icon className="size-5" /></span>
                          <span className="mt-3 block font-semibold text-forest-900">{t.short === 'Rehabilitation centre' ? 'Rehabilitation centre' : t.short}</span>
                          <span className="mt-1 block text-xs leading-relaxed text-ink-muted">{t.description}</span>
                        </button>
                      );
                    })}
                  </div>
                  <FormDescription>Administrator accounts cannot be created here.</FormDescription>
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
              <fieldset className="space-y-4 rounded-2xl border border-cream-300 bg-white p-4 sm:p-5">
                <legend className="px-1 text-sm font-semibold text-forest-900"><MapPin className="mr-1 inline size-4 text-forest-500" />Location on the map</legend>
                <p className="text-sm text-ink-muted">Place your office or facility on the map so people can find you. In step 4 you can choose to show only the general area.</p>
                <Suspense fallback={<div className="h-80 animate-pulse rounded-2xl bg-cream-200" />}>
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
                  <div className="grid gap-4 sm:grid-cols-2">
                    <TextField control={form.control} name="ngoBureauNumber" label="NGO Bureau registration number" />
                    <TextField control={form.control} name="ursbNumber" label="URSB registration number" optional description="If registered with URSB, e.g. as a company limited by guarantee." />
                  </div>
                  <TextField control={form.control} name="certificateNumber" label="Certificate of Registration number" optional />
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
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <TextField control={form.control} name="certificateNumber" label="Certificate of Registration number" optional />
                    <TextField control={form.control} name="permitNumber" label="Permit to Operate number" optional description="Where your district requires one." />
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
                  <TextField control={form.control} name="licenceExpiry" label="Licence expiry date" type="date" optional min={today()} className="sm:max-w-[50%]" description="If your licence expires." />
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
                  <section key={category} className="rounded-3xl bg-cream-200/60 p-4 ring-1 ring-cream-300 sm:p-5">
                    <div className="mb-4 flex items-center gap-3">
                      <span className="grid size-9 place-items-center rounded-lg bg-forest-600 text-white"><c.icon className="size-4.5" /></span>
                      <div className="min-w-0 flex-1"><h3 className="font-semibold text-forest-900">{c.label}</h3><p className="text-xs text-ink-subtle">Describe each service you offer in this category.</p></div>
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
                        className={cn('rounded-xl border bg-white p-4 text-left transition-all', field.value === value ? 'border-forest-500 ring-4 ring-forest-500/10' : 'border-cream-300 hover:border-forest-200')}>
                        <span className="flex items-center justify-between font-semibold text-forest-900">{label}{field.value === value && <Check className="size-4 text-forest-600" />}</span>
                        <span className="mt-1 block text-sm text-ink-muted">{hint}</span>
                      </button>
                    ))}
                  </div>
                  {sensitive && <FormDescription className="text-ember-800">Recommended: general area only. Shelters, rehabilitation centres and child or family protection services should not reveal where the people they support stay.</FormDescription>}
                  <FormMessage />
                </FormItem>
              )} />
              <YesNoField control={form.control} name="acceptsPublicEnquiries" label="Do you accept enquiries directly from the public?" hint="If yes, people who find you can contact you directly." />
              <YesNoField control={form.control} name="requiresReferral" label="Do people need a referral from another organisation?" hint="For example from a CBO, health centre or local leader." />
            </>
          )}

          {step === 4 && (
            <>
              <p className="text-sm text-ink-muted">This person manages the organisation’s Mirembe account and is the contact for verification.</p>
              <TextField control={form.control} name="fullName" label="Full name" autoComplete="name" />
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

          {step === 5 && <ReviewStep v={v} type={type?.label ?? ''} goTo={setStep} />}

          {formError && <p role="alert" className="flex items-start gap-2.5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-100"><AlertCircle className="mt-0.5 size-4 shrink-0" />{formError}</p>}

          <div className="flex gap-3 pt-2">
            {step > 0 && <Button type="button" variant="outline" size="lg" onClick={back} disabled={register.isPending}><ArrowLeft /> Back</Button>}
            <Button type="submit" size="lg" className="flex-1" disabled={register.isPending}>
              {register.isPending ? <><Loader2 className="animate-spin" /> Submitting registration…</> : step === STEPS.length - 1 ? <><FileText /> Submit registration</> : <>Continue <ArrowRight /></>}
            </Button>
          </div>
        </form>
      </Form>

      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={removing ? `Remove ${serviceCategory(removing).label}?` : ''}
        description="The services you described in this category will be removed from the form."
        confirmLabel="Remove category"
        tone="destructive"
        onConfirm={() => { if (removing) dropCategory(removing); setRemoving(null); }}
      />
    </AuthShell>
  );
}

// ---------------- Pieces ----------------

/** The picker's value, when both form fields hold valid numbers. */
function coords(lat: string, lng: string) {
  const latitude = Number(lat);
  const longitude = Number(lng);
  return lat.trim() && lng.trim() && Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : null;
}

function Note({ children }: { children: ReactNode }) {
  return <p className="flex gap-2.5 rounded-xl bg-forest-50 p-4 text-sm text-forest-900 ring-1 ring-forest-100"><Info className="mt-0.5 size-4 shrink-0 text-forest-600" /><span>{children}</span></p>;
}

function YesNoField({ control, name, label, hint }: { control: ReturnType<typeof useForm<Values>>['control']; name: 'acceptsPublicEnquiries' | 'requiresReferral'; label: string; hint: string }) {
  return (
    <FormField control={control} name={name} render={({ field }) => (
      <FormItem>
        <FormLabel>{label}</FormLabel>
        <div role="radiogroup" aria-label={label} className="flex gap-2">
          {(['yes', 'no'] as const).map((o) => (
            <button key={o} type="button" role="radio" aria-checked={field.value === o} onClick={() => field.onChange(o)} onBlur={field.onBlur}
              className={cn('h-10 min-w-24 rounded-lg px-4 text-sm font-medium ring-1 transition-colors', field.value === o ? 'bg-forest-600 text-white ring-forest-600' : 'bg-white text-forest-900 ring-cream-400 hover:ring-forest-300')}>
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
          <button type="button" onClick={onToggle} className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-ink-subtle hover:text-forest-700" aria-label={show ? 'Hide passwords' : 'Show passwords'}>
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
        <li key={label} className={cn('flex items-center gap-1.5', ok ? 'text-forest-700' : 'text-ink-subtle')}>
          <span className={cn('grid size-4 place-items-center rounded-full', ok ? 'bg-forest-600 text-white' : 'bg-cream-200')}>{ok && <Check className="size-2.5" />}</span>{label}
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
      <Review title="Organisation information" onEdit={() => goTo(0)} rows={[['Type', type], ['Name', v.name], ['District', v.district], ['Address', v.address], ['Map location', `${v.latitude}, ${v.longitude}`], ['Website', dash(v.website)]]} />
      <Review title="Registration information" onEdit={() => goTo(1)} rows={registrationRows} />
      <section className="rounded-2xl border border-cream-300 bg-white p-5">
        <ReviewHeader title={`Selected services (${services.length})`} onEdit={() => goTo(2)} />
        <ul className="mt-3 space-y-2.5">
          {services.map((s, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2 text-sm">
              <CategoryChip category={s.category as ServiceCategoryKey} />
              <span className="font-medium text-forest-900">{s.name}</span>
              <span className="text-ink-subtle">· {availabilityInfo(s.availability).label}</span>
            </li>
          ))}
        </ul>
      </section>
      <Review title="Locations served" onEdit={() => goTo(3)} rows={[
        ['Districts', v.districtsServed.join(', ')], ['Communities', dash(v.communitiesServed)], ['Hours', v.operatingHours], ['Availability', availabilityInfo(v.availability).label],
        ['Capacity', dash(v.capacity)], ['On the public map', v.locationVisibility === 'APPROXIMATE' ? 'General area only' : 'Exact location'], ['Public enquiries', v.acceptsPublicEnquiries === 'yes' ? 'Accepted' : 'Not accepted'], ['Referral needed', v.requiresReferral === 'yes' ? 'Yes' : 'No'],
      ]} />
      <Review title="Contact information" onEdit={() => goTo(4)} rows={[['Organisation email', v.email], ['Organisation phone', v.phone], ['Administrator', v.fullName], ['Sign-in email', v.adminEmail], ['Administrator phone', v.adminPhone]]} />
      <p className="flex gap-2.5 rounded-xl bg-ember-50 p-4 text-sm text-ember-800 ring-1 ring-ember-100">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-ember-600" />
        <span>Your organisation will be <strong>pending verification</strong> until a Mirembe administrator approves it. It will not appear in Find Support, or receive referrals, until then.</span>
      </p>
    </div>
  );
}

function ReviewHeader({ title, onEdit }: { title: string; onEdit: () => void }) {
  return <div className="flex items-center justify-between"><h3 className="text-sm font-semibold text-forest-900">{title}</h3><Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={onEdit}>Edit</Button></div>;
}

function Review({ title, rows, onEdit }: { title: string; rows: [string, ReactNode][]; onEdit: () => void }) {
  return (
    <section className="rounded-2xl border border-cream-300 bg-white p-5">
      <ReviewHeader title={title} onEdit={onEdit} />
      <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[11rem_1fr]">
        {rows.map(([k, val]) => <div key={k} className="contents"><dt className="text-ink-subtle">{k}</dt><dd className="break-words text-forest-900">{val}</dd></div>)}
      </dl>
    </section>
  );
}

/** Shown after the API confirms the registration. Reports only what the server confirmed. */
function Registered({ done }: { done: { response: OrganisationRegistrationResponse; email: string; sent: number } }) {
  const org = done.response.organization;
  const saved = org.services;
  const type: DirectoryOrganisationType = org.type;
  return (
    <AuthShell title="Registration received" subtitle={<>Thank you. <strong className="text-forest-900">{org.name}</strong> is registered and waiting for verification.</>} aside={ASIDE}>
      <div className="rounded-2xl border border-cream-300 bg-white p-6 shadow-card">
        <div className="flex gap-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-ember-50 text-ember-600 ring-1 ring-ember-100"><Clock className="size-5" /></span>
          <div className="text-sm text-ink-muted">
            <p className="font-semibold text-forest-900">Status: pending verification</p>
            <p className="mt-1">A Mirembe administrator reviews every {organisationType(type).label.toLowerCase()} before it is listed in Find Support or can work on cases.</p>
          </div>
        </div>
        {saved ? (
          <p className="mt-5 flex gap-2.5 rounded-xl bg-forest-50 p-3.5 text-sm text-forest-900 ring-1 ring-forest-100">
            <Check className="mt-0.5 size-4 shrink-0 text-forest-600" />{saved.length} {saved.length === 1 ? 'service was' : 'services were'} saved to your profile. They become public once you are verified.
          </p>
        ) : done.sent > 0 && (
          <p className="mt-5 flex gap-2.5 rounded-xl bg-ember-50 p-3.5 text-sm text-ember-800 ring-1 ring-ember-100">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-ember-600" />The server did not confirm that your services were saved. After signing in, check your services and add any that are missing.
          </p>
        )}
        <ol className="mt-6 space-y-3 border-t border-cream-200 pt-5 text-sm">
          {[
            <>Sign in with <strong className="text-forest-900">{done.email}</strong>.</>,
            <>Open <strong className="text-forest-900">Verification</strong> and add your registration certificate{type === 'REHABILITATION_CENTRE' ? ', operating licence' : type === 'NGO' ? ', permit of operation' : ''} and other supporting documents.</>,
            <>You will be notified when the administrator decides.</>,
          ].map((t, i) => (
            <li key={i} className="flex gap-3"><span className="tabular grid size-6 shrink-0 place-items-center rounded-full bg-forest-50 text-xs font-semibold text-forest-700">{i + 1}</span><span className="text-ink-muted">{t}</span></li>
          ))}
        </ol>
      </div>
      <Button asChild size="lg" className="mt-6 w-full"><Link to="/login">Sign in to continue <ArrowRight /></Link></Button>
    </AuthShell>
  );
}
