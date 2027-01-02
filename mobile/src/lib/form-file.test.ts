import { addFile } from './form-file';

const formOf = () => {
  const append = jest.fn();
  return { append, form: { append } as unknown as FormData };
};

it("sends a phone's file by its address, which is the only way the phone apps can", () => {
  const { append, form } = formOf();
  addFile(form, 'file', { uri: 'file:///cache/1/Ratio.pdf', type: 'application/pdf' } as unknown as Blob, 'Ratio.pdf');
  expect(append).toHaveBeenCalledWith('file', { uri: 'file:///cache/1/Ratio.pdf', name: 'Ratio.pdf', type: 'application/pdf' });
});

it("sends a browser's file as its bytes, with its name", () => {
  const { append, form } = formOf();
  const bytes = new Blob(['x']);
  addFile(form, 'file', bytes, 'Ratio.pdf');
  expect(append).toHaveBeenCalledWith('file', bytes, 'Ratio.pdf');
});
