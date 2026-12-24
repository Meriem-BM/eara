import { nameKey } from '../text.ts';

/** The people a name can mean: those with that whole name, else those with that first name. */
function peopleNamed<P extends { name: string }>(people: readonly P[], name: string): P[] {
  const wanted = nameKey(name);
  const whole = people.filter((person) => nameKey(person.name) === wanted);
  if (whole.length > 0 || wanted.includes(' ')) return whole;
  return people.filter((person) => nameKey(person.name).split(' ')[0] === wanted);
}

/** The members a name or an address can mean. An address means only its owner. */
export function membersCalled<M extends { name: string; email: string }>(
  members: readonly M[],
  nameOrEmail: string,
): M[] {
  const wanted = nameKey(nameOrEmail);
  const addressed = members.filter((member) => nameKey(member.email) === wanted);
  return addressed.length > 0 ? addressed : peopleNamed(members, nameOrEmail);
}
