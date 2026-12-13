/**
 * Creates ten NGOs, ten CBOs and ten rehabilitation centres, each with a sign-in and services.
 *
 *   npm run db:seed:organizations
 *
 * Safe to run again: an email or organisation name that already exists is skipped.
 * Nothing else is deleted or changed. Every new account uses the same password.
 */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient, type CounsellingType, type DeliveryMode, type OrganizationType, type SupportCategory } from '@prisma/client';
import { mustHideExactLocation, publicPoint } from '../src/utils/location.js';

const PASSWORD = 'Changemenow@12';

type ServiceSeed = {
  name: string;
  category: SupportCategory;
  description: string;
  counsellingTypes?: CounsellingType[];
  deliveryModes?: DeliveryMode[];
};

type OrgSeed = {
  name: string;
  type: OrganizationType;
  email: string;
  contact: string;
  district: string;
  lat: number;
  lng: number;
  description: string;
  services: ServiceSeed[];
};

const orgs: OrgSeed[] = [
  { name: 'Kampala Learning Bridge', type: 'NGO', email: 'ngo.kampala@mirembe.test', contact: 'Amina Nalubega', district: 'Kampala', lat: 0.3476, lng: 32.5825, description: 'Helps families in Kampala with school fees, materials and a return to school.', services: [{ name: 'School fees and materials', category: 'EDUCATION', description: 'School fees, uniforms and materials for children who have left school.' }] },
  { name: 'Gulu Health Access', type: 'NGO', email: 'ngo.gulu@mirembe.test', contact: 'Okello James', district: 'Gulu', lat: 2.7746, lng: 32.299, description: 'Helps people in Gulu reach a clinic and cover treatment costs.', services: [{ name: 'Clinic access', category: 'HEALTH', description: 'Help with clinic visits, treatment costs and medicines.' }] },
  { name: 'Mbale Food Circle', type: 'NGO', email: 'ngo.mbale@mirembe.test', contact: 'Nafula Sarah', district: 'Mbale', lat: 1.0644, lng: 34.1794, description: 'Provides food parcels and nutrition support in Mbale.', services: [{ name: 'Food parcels', category: 'FOOD', description: 'Food parcels and feeding support for households.' }] },
  { name: 'Mbarara Work Start', type: 'NGO', email: 'ngo.mbarara@mirembe.test', contact: 'Tumwesigye Peter', district: 'Mbarara', lat: -0.6072, lng: 30.6545, description: 'Offers skills training and small-business support in Mbarara.', services: [{ name: 'Skills training', category: 'LIVELIHOOD', description: 'Vocational training and support to start small work.' }] },
  { name: 'Arua Water Point', type: 'NGO', email: 'ngo.arua@mirembe.test', contact: 'Drani Grace', district: 'Arua', lat: 3.0201, lng: 30.9111, description: 'Works on safe water and sanitation in Arua.', services: [{ name: 'Safe water and sanitation', category: 'WATER_SANITATION', description: 'Water points, containers and hygiene support.' }] },
  { name: 'Jinja Family Care', type: 'NGO', email: 'ngo.jinja@mirembe.test', contact: 'Namukose Ruth', district: 'Jinja', lat: 0.4244, lng: 33.2041, description: 'Supports mothers and families in Jinja.', services: [{ name: 'Family support', category: 'WOMEN_FAMILY', description: 'Support for mothers, families and survivors of violence.' }] },
  { name: 'Lira Ability House', type: 'NGO', email: 'ngo.lira@mirembe.test', contact: 'Akello Mary', district: 'Lira', lat: 2.2499, lng: 32.8998, description: 'Provides assistive devices and inclusion support in Lira.', services: [{ name: 'Assistive devices', category: 'DISABILITY', description: 'Devices, therapy referrals and inclusion support.' }] },
  { name: 'Kabarole Shelter Desk', type: 'NGO', email: 'ngo.kabarole@mirembe.test', contact: 'Mugisha David', district: 'Kabarole', lat: 0.671, lng: 30.2748, description: 'Arranges emergency shelter in Kabarole.', services: [{ name: 'Emergency shelter', category: 'SHELTER', description: 'Short-term shelter and help with a safe place to stay.' }] },
  { name: 'Masaka Child Watch', type: 'NGO', email: 'ngo.masaka@mirembe.test', contact: 'Nakato Joyce', district: 'Masaka', lat: -0.3376, lng: 31.73, description: 'Responds to child protection concerns in Masaka.', services: [{ name: 'Child protection', category: 'PROTECTION', description: 'Follow-up for children facing abuse, neglect or living without care.' }] },
  { name: 'Soroti Rapid Help', type: 'NGO', email: 'ngo.soroti@mirembe.test', contact: 'Opolot Samuel', district: 'Soroti', lat: 1.715, lng: 33.6111, description: 'Gives immediate help after a crisis in Soroti.', services: [{ name: 'Emergency assistance', category: 'EMERGENCY', description: 'Immediate help after displacement, disaster or a household crisis.' }] },

  { name: 'Wakiso Neighbour Table', type: 'CBO', email: 'cbo.wakiso@mirembe.test', contact: 'Babirye Florence', district: 'Wakiso', lat: 0.4044, lng: 32.4594, description: 'A community group in Wakiso that shares food parcels.', services: [{ name: 'Community food parcels', category: 'FOOD', description: 'Food parcels arranged by the community group.' }] },
  { name: 'Mukono Classroom Friends', type: 'CBO', email: 'cbo.mukono@mirembe.test', contact: 'Ssemakula John', district: 'Mukono', lat: 0.3533, lng: 32.7553, description: 'A community group in Mukono that helps children stay in school.', services: [{ name: 'School return support', category: 'EDUCATION', description: 'Materials and follow-up so children can return to school.' }] },
  { name: 'Hoima Parish Committee', type: 'CBO', email: 'cbo.hoima@mirembe.test', contact: 'Kiiza Agnes', district: 'Hoima', lat: 1.4331, lng: 31.3524, description: 'A community committee in Hoima that links households to local help.', services: [{ name: 'Community referrals', category: 'COMMUNITY_DEVELOPMENT', description: 'Local visits and referrals to groups that can help.' }] },
  { name: 'Kabale Highland Pantry', type: 'CBO', email: 'cbo.kabale@mirembe.test', contact: 'Turyamureeba Ben', district: 'Kabale', lat: -1.2486, lng: 29.9899, description: 'A community group in Kabale that organises food support.', services: [{ name: 'Feeding support', category: 'FOOD', description: 'Food and nutrition support in the parish.' }] },
  { name: 'Kitgum Care Circle', type: 'CBO', email: 'cbo.kitgum@mirembe.test', contact: 'Aciro Susan', district: 'Kitgum', lat: 3.2783, lng: 32.8867, description: 'A community group in Kitgum that follows up child protection concerns.', services: [{ name: 'Child follow-up', category: 'PROTECTION', description: 'Community follow-up for children who need protection.' }] },
  { name: 'Tororo Clinic Companions', type: 'CBO', email: 'cbo.tororo@mirembe.test', contact: 'Were Paul', district: 'Tororo', lat: 0.6928, lng: 34.181, description: 'A community group in Tororo that helps people reach care.', services: [{ name: 'Clinic accompaniment', category: 'HEALTH', description: 'Help to reach a clinic and keep a treatment appointment.' }] },
  { name: 'Masindi Hands at Work', type: 'CBO', email: 'cbo.masindi@mirembe.test', contact: 'Byaruhanga Alice', district: 'Masindi', lat: 1.6744, lng: 31.715, description: 'A community group in Masindi that runs skills sessions.', services: [{ name: 'Local skills sessions', category: 'LIVELIHOOD', description: 'Short skills sessions and links to small work.' }] },
  { name: 'Iganga Mothers Group', type: 'CBO', email: 'cbo.iganga@mirembe.test', contact: 'Nasike Harriet', district: 'Iganga', lat: 0.6092, lng: 33.4686, description: 'A mothers group in Iganga.', services: [{ name: 'Mothers support', category: 'WOMEN_FAMILY', description: 'Group support for mothers and families.' }] },
  { name: 'Kasese Spring Keepers', type: 'CBO', email: 'cbo.kasese@mirembe.test', contact: 'Bwambale Joseph', district: 'Kasese', lat: 0.1833, lng: 30.0833, description: 'A community group in Kasese that looks after water points.', services: [{ name: 'Water point care', category: 'WATER_SANITATION', description: 'Care of water points and hygiene items.' }] },
  { name: 'Ntungamo Village Link', type: 'CBO', email: 'cbo.ntungamo@mirembe.test', contact: 'Tumusiime Esther', district: 'Ntungamo', lat: -0.8794, lng: 30.2642, description: 'A community group in Ntungamo that connects households with help nearby.', services: [{ name: 'Village coordination', category: 'COMMUNITY_DEVELOPMENT', description: 'Coordination between the village and organisations that can help.' }] },

  { name: 'Kampala Recovery House', type: 'REHABILITATION_CENTRE', email: 'centre.kampala@mirembe.test', contact: 'Kato Daniel', district: 'Kampala', lat: 0.3136, lng: 32.5811, description: 'A rehabilitation centre in Kampala for recovery from addiction.', services: [{ name: 'Residential recovery', category: 'REHABILITATION', description: 'Residential recovery from addiction.' }, { name: 'Addiction counselling', category: 'COUNSELLING', description: 'Counselling during recovery.', counsellingTypes: ['ADDICTION', 'RELAPSE_PREVENTION'], deliveryModes: ['IN_PERSON'] }] },
  { name: 'Gulu Step Forward Centre', type: 'REHABILITATION_CENTRE', email: 'centre.gulu@mirembe.test', contact: 'Lakot Patricia', district: 'Gulu', lat: 2.766, lng: 32.305, description: 'A rehabilitation centre in Gulu.', services: [{ name: 'Recovery programme', category: 'REHABILITATION', description: 'Residential and outpatient recovery.' }] },
  { name: 'Mbarara Counselling Room', type: 'REHABILITATION_CENTRE', email: 'centre.mbarara@mirembe.test', contact: 'Atuhaire Claire', district: 'Mbarara', lat: -0.616, lng: 30.66, description: 'A centre in Mbarara for counselling and psychosocial care.', services: [{ name: 'Psychosocial counselling', category: 'COUNSELLING', description: 'Individual and family counselling.', counsellingTypes: ['INDIVIDUAL', 'FAMILY', 'MENTAL_HEALTH'], deliveryModes: ['IN_PERSON'] }] },
  { name: 'Mbale New Path Centre', type: 'REHABILITATION_CENTRE', email: 'centre.mbale@mirembe.test', contact: 'Watsemba Isaac', district: 'Mbale', lat: 1.07, lng: 34.17, description: 'A rehabilitation centre in Mbale.', services: [{ name: 'Recovery stay', category: 'REHABILITATION', description: 'A stay for people recovering from addiction or injury.' }] },
  { name: 'Arua Listening Centre', type: 'REHABILITATION_CENTRE', email: 'centre.arua@mirembe.test', contact: 'Ayikoru Betty', district: 'Arua', lat: 3.03, lng: 30.9, description: 'A centre in Arua for trauma and crisis counselling.', services: [{ name: 'Trauma counselling', category: 'COUNSELLING', description: 'Trauma and crisis counselling.', counsellingTypes: ['TRAUMA', 'CRISIS'], deliveryModes: ['IN_PERSON', 'REMOTE'] }] },
  { name: 'Jinja Recovery Yard', type: 'REHABILITATION_CENTRE', email: 'centre.jinja@mirembe.test', contact: 'Isabirye Mark', district: 'Jinja', lat: 0.43, lng: 33.21, description: 'A rehabilitation centre in Jinja.', services: [{ name: 'Outpatient recovery', category: 'REHABILITATION', description: 'Outpatient recovery and aftercare.' }] },
  { name: 'Lira Care Sessions', type: 'REHABILITATION_CENTRE', email: 'centre.lira@mirembe.test', contact: 'Acen Rose', district: 'Lira', lat: 2.24, lng: 32.91, description: 'A centre in Lira for group and family counselling.', services: [{ name: 'Group counselling', category: 'COUNSELLING', description: 'Group and family counselling.', counsellingTypes: ['GROUP', 'FAMILY'], deliveryModes: ['IN_PERSON'] }] },
  { name: 'Kabarole Quiet House', type: 'REHABILITATION_CENTRE', email: 'centre.kabarole@mirembe.test', contact: 'Kemigisa Joan', district: 'Kabarole', lat: 0.66, lng: 30.28, description: 'A rehabilitation centre in Kabarole.', services: [{ name: 'Residential rehabilitation', category: 'REHABILITATION', description: 'Residential rehabilitation and recovery.' }] },
  { name: 'Soroti Aftercare Centre', type: 'REHABILITATION_CENTRE', email: 'centre.soroti@mirembe.test', contact: 'Amongin Faith', district: 'Soroti', lat: 1.72, lng: 33.62, description: 'A centre in Soroti for aftercare counselling.', services: [{ name: 'Aftercare counselling', category: 'COUNSELLING', description: 'Aftercare and relapse prevention.', counsellingTypes: ['AFTERCARE', 'RELAPSE_PREVENTION'], deliveryModes: ['IN_PERSON'] }] },
  { name: 'Hoima Steady Ground', type: 'REHABILITATION_CENTRE', email: 'centre.hoima@mirembe.test', contact: 'Tugume Brian', district: 'Hoima', lat: 1.44, lng: 31.36, description: 'A rehabilitation centre in Hoima.', services: [{ name: 'Recovery and aftercare', category: 'REHABILITATION', description: 'Recovery from addiction with aftercare.' }] },
];

const prisma = new PrismaClient();

async function main() {
  const rounds = Math.max(10, Number(process.env.BCRYPT_ROUNDS) || 12);
  const passwordHash = await bcrypt.hash(PASSWORD, rounds);
  let created = 0;
  let skipped = 0;
  for (const org of orgs) {
    const [emailTaken, nameTaken] = await Promise.all([
      prisma.user.findUnique({ where: { email: org.email }, select: { id: true } }),
      prisma.organization.findFirst({ where: { name: { equals: org.name, mode: 'insensitive' } }, select: { id: true } }),
    ]);
    if (emailTaken || nameTaken) {
      skipped += 1;
      console.log(`skip  ${org.email}  ${org.name}`);
      continue;
    }
    const categories = org.services.map((service) => service.category);
    const point = publicPoint(org.lat, org.lng, 'APPROXIMATE', mustHideExactLocation(org.type, categories));
    await prisma.$transaction(async (tx) => {
      const saved = await tx.organization.create({
        data: {
          name: org.name,
          type: org.type,
          description: org.description,
          email: org.email,
          phone: '+256700100200',
          district: org.district,
          districtsServed: [org.district],
          contactPerson: org.contact,
          availability: 'AVAILABLE',
          acceptsPublicEnquiries: true,
          availableCapacity: 20,
          operatingHours: 'Monday to Friday, 8:00–17:00',
          latitude: org.lat,
          longitude: org.lng,
          ...point,
          verificationStatus: 'VERIFIED',
          verificationMethod: 'SEED',
          verificationNote: 'Account created by the organisation seed.',
          verifiedAt: new Date(),
        },
      });
      for (const service of org.services) {
        await tx.service.create({
          data: {
            organizationId: saved.id,
            name: service.name,
            category: service.category,
            description: service.description,
            districtsServed: [org.district],
            availability: 'AVAILABLE',
            isActive: true,
            isPubliclyListed: true,
            counsellingTypes: service.counsellingTypes ?? [],
            deliveryModes: service.deliveryModes ?? [],
          },
        });
      }
      await tx.user.create({
        data: {
          email: org.email,
          passwordHash,
          fullName: org.contact,
          role: org.type,
          organizationId: saved.id,
          isActive: true,
        },
      });
    });
    created += 1;
    console.log(`add   ${org.type.padEnd(22)} ${org.email.padEnd(28)} ${org.name}`);
  }
  console.log(`Done. Created ${created}, skipped ${skipped}. Password for every new account: ${PASSWORD}`);
}

main()
  .catch((err: Error) => {
    console.error(`Seed failed: ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
