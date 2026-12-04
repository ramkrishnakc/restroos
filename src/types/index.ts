export interface CarouselSlide {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  active: boolean;
  tag?: string;
}

export const DEFAULT_AVATAR = '/src/assets/images/avatar.jpg';
