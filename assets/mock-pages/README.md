# Mock page pictures

A copy of every picture the mock (sample) pages draw, one folder per page area. The app does not
read this folder: it still loads the originals from `mobile/src/mock/images` and `mobile/assets/images`,
so changing a picture here changes nothing on screen.

- `index.csv` lists each picture, where the original lives and which mock file uses it.
- A picture used by more than one page area is copied into each of them.
- `unused/` holds pictures in `mobile/src/mock/images` that no mock page uses any more.
