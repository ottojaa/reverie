import { createFileRoute } from '@tanstack/react-router';
import { FavouritesPage } from '../pages/Favourites';

export const Route = createFileRoute('/favourites')({
    component: FavouritesPage,
});
