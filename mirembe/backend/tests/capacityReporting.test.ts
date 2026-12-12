import { expect, it } from 'vitest';
import { api, bearer, createOrg, login } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';

it('records provider capacity assertions and keeps service history scoped to its owner', async () => {
  const ngo = await createOrg('NGO');
  const other = await createOrg('NGO');
  const [owner, outsider] = await Promise.all([login(ngo.user.email), login(other.user.email)]);
  const own = bearer(owner);
  const service = await prisma.service.findFirstOrThrow({ where: { organizationId: ngo.org.id } });
  const path = '/api/organizations/me';
  await api().patch(path).set(own).send({ operatingHours: 'Weekday afternoons' }).expect(200);
  expect((await api().get(path + '/capacity-history').set(own).expect(200)).body.data).toHaveLength(0);
  await api().patch(path).set(own).send({ availableCapacity: 2, availability: 'LIMITED' }).expect(200);
  const report = (await api().get(path + '/capacity-history').set(own).expect(200)).body.data;
  expect(report).toMatchObject([{ actor: { fullName: ngo.user.fullName },
    metadata: { previous: { availableCapacity: 10 }, current: { availableCapacity: 2, availability: 'LIMITED' } } }]);
  expect((await api().get(path + '/capacity-history').set(bearer(outsider)).expect(200)).body.data).toHaveLength(0);
  await api().patch('/api/services/' + service.id).set(own).send({ availableCapacity: 0 }).expect(200);
  const history = '/api/services/' + service.id + '/capacity-history';
  expect((await api().get(history).set(own).expect(200)).body.data[0].metadata.current.availableCapacity).toBe(0);
  await api().get(history).set(bearer(outsider)).expect(404);
});

it('keeps closed matching services out of available results and labels an unconfirmed capacity report', async () => {
  const cbo = await createOrg('CBO', { district: 'Jinja' });
  const available = await createOrg('NGO', { district: 'Jinja' });
  const full = await createOrg('NGO', { district: 'Jinja' });
  const outside = await createOrg('NGO', { district: 'Gulu' });
  await prisma.service.updateMany({ where: { organizationId: full.org.id }, data: { availableCapacity: 0 } });
  const auth = bearer(await login(cbo.user.email));
  const visible = await api().get('/api/cbo/ngos/eligible?category=FOOD&district=Jinja&availableOnly=true').set(auth).expect(200);
  expect(visible.body.data).toEqual(expect.arrayContaining([expect.objectContaining({ id: available.org.id, capacityStatus: 'UNCONFIRMED' })]));
  expect(visible.body.data.map((item: { id: string }) => item.id)).not.toContain(full.org.id);
  expect(visible.body.data.map((item: { id: string }) => item.id)).not.toContain(outside.org.id);
});
