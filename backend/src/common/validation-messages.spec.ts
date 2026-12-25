import { validationMessages } from './validation-messages';

it('putanju dobijaju samo podrazumevane poruke', () => {
  const nested = (property: string, message: string) => ({
    property: 'restaurant',
    children: [{ property, constraints: { rule: message } }],
  });
  expect(
    validationMessages([
      nested('imageUrl', 'Link slike mora biti ispravan'),
      nested('city', 'city should not be empty'),
      { property: 'name', constraints: { rule: 'name must be a string' } },
    ]),
  ).toEqual([
    'Link slike mora biti ispravan',
    'restaurant.city should not be empty',
    'name must be a string',
  ]);
});
