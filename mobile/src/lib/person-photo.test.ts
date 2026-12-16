import { personPhoto } from './person-photo';

describe('personPhoto', () => {
  it('serves the photo the API names from the API', () => {
    expect(personPhoto('/api/v1/site/assets/people/sarah.png', 'http://localhost:8088')).toEqual({
      uri: 'http://localhost:8088/api/v1/site/assets/people/sarah.png',
    });
  });

  it('has no photo when the person has none', () => {
    expect(personPhoto(null, 'http://localhost:8088')).toBeUndefined();
    expect(personPhoto(undefined, 'http://localhost:8088')).toBeUndefined();
    expect(personPhoto('', 'http://localhost:8088')).toBeUndefined();
  });

  it('keeps a full address as it is', () => {
    expect(personPhoto('https://cdn.example.org/a.png', 'http://localhost:8088')).toEqual({ uri: 'https://cdn.example.org/a.png' });
  });
});
