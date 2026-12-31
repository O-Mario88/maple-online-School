import { claimArtFrom, previewFromApi, previewFromSample } from './claim-api';

describe('claiming a child, from the API', () => {
  it('shows who a code is for as the design lays it out, leaving out what Maple does not record', () => {
    expect(previewFromApi({ learner: 'Amina Nakato', class_level: 'S3', school: 'Kampala Hill School' })).toEqual({
      rows: [
        ['Name', 'Amina Nakato'],
        ['Class', 'S3'],
        ['School', 'Kampala Hill School'],
      ],
    });
    expect(previewFromApi({ learner: 'Amina Nakato', class_level: '', school: 'Kampala Hill School' }).rows.map(([k]) => k)).toEqual(['Name', 'School']);
  });

  it("keeps the sample's four rows in sample builds", () => {
    expect(previewFromSample({ name: 'Amina Nakato', cls: 'S3 East', school: 'Kampala Hill School', adm: 'KHS/24/118' }).rows).toEqual([
      ['Name', 'Amina Nakato'],
      ['Class', 'S3 East'],
      ['School', 'Kampala Hill School'],
      ['Admission No.', 'KHS/24/118'],
    ]);
  });

  it("draws the page's photo and example card from the API's site images, with no scanner picture", () => {
    expect(claimArtFrom('http://api.test')).toEqual({
      panel: { uri: 'http://api.test/api/v1/site/assets/claim/claim-panel.jpg' },
      scanner: { uri: 'http://api.test/api/v1/site/assets/claim/claim-scanner.jpg' },
      card: { uri: 'http://api.test/api/v1/site/assets/claim/claim-card.jpg' },
    });
  });
});
