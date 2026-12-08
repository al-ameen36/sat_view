import { useEffect, useState } from 'react';
import { createFarmId, parseStoredFarms } from '../farms';
import type { FarmDetails, LngLat } from '../types';

const STORAGE_KEY = 'farmsat.farms.v1';

function readFarms() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return { farms: stored ? parseStoredFarms(JSON.parse(stored)) : [], error: '' };
  } catch {
    return {
      farms: [],
      error: 'Saved farms could not be read. New farms will remain available for this session.',
    };
  }
}

export default function useFarms() {
  const [initial] = useState(readFarms);
  const [farms, setFarms] = useState(initial.farms);
  const [storageError, setStorageError] = useState(initial.error);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(farms));
      setStorageError('');
    } catch {
      setStorageError(
        'Browser storage is unavailable. Farms will be lost when this page is closed.',
      );
    }
  }, [farms]);

  function addFarm(details: FarmDetails, polygon: LngLat[], id = createFarmId()) {
    const now = new Date().toISOString();
    const farm = {
      id,
      name: details.name.trim(),
      owner: details.owner.trim(),
      crop: details.crop.trim(),
      polygon,
      createdAt: now,
      updatedAt: now,
    };
    setFarms((current) => [farm, ...current.filter((item) => item.id !== farm.id)]);
    return farm;
  }

  function updateFarm(id: string, details: FarmDetails) {
    setFarms((current) =>
      current.map((farm) =>
        farm.id === id
          ? {
              ...farm,
              name: details.name.trim(),
              owner: details.owner.trim(),
              crop: details.crop.trim(),
              updatedAt: new Date().toISOString(),
            }
          : farm,
      ),
    );
  }

  function deleteFarm(id: string) {
    setFarms((current) => current.filter((farm) => farm.id !== id));
  }

  return { farms, addFarm, updateFarm, deleteFarm, storageError };
}
