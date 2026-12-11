interface Artwork {
  readonly title: string;
  readonly imageUrl: string;
  readonly sourceUrl: string;
  readonly credit: string;
}

export const openFilmArtwork: Readonly<Record<string, Artwork>> = {
  'big-buck-bunny': {
    title: 'Big Buck Bunny',
    imageUrl: 'cinema/big-buck-bunny.jpg',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Big_Buck_Bunny_-_forest.jpg',
    credit: 'Blender Foundation / Project Peach',
  },
  'tears-of-steel': {
    title: 'Tears of Steel',
    imageUrl: 'cinema/tears-of-steel.jpg',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Tears_of_Steel_frame_03_3c.jpg',
    credit: 'Blender Foundation / Project Mango',
  },
};
