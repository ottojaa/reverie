import { createContext, useContext } from 'react';

interface OrganizeContextType {
    openOrganize: () => void;
}

export const OrganizeContext = createContext<OrganizeContextType>({ openOrganize: () => undefined });

export function useOrganize() {
    return useContext(OrganizeContext);
}
