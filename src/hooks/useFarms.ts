import { useEffect, useState } from 'react';
import { createFarmId, parseStoredFarms } from '../farms';
import type { Farm, FarmDetails, LngLat } from '../types';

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
    const farm: Farm = {
      id,
      name: details.name.trim(),
      owner: details.owner.trim(),
      crop: details.crop.trim(),
      polygon,
      groupId: details.groupId ?? null,
      color: details.color ?? null,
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
              groupId: details.groupId ?? null,
              color: details.color ?? null,
              updatedAt: new Date().toISOString(),
            }
          : farm,
      ),
    );
  }

  function deleteFarm(id: string) {
    setFarms((current) => current.filter((farm) => farm.id !== id));
  }

  function deleteFarms(ids: Iterable<string>) {
    const targets = new Set(ids);
    if (!targets.size) return;
    setFarms((current) => current.filter((farm) => !targets.has(farm.id)));
  }

  function assignGroup(ids: Iterable<string>, groupId: string | null) {
    const targets = new Set(ids);
    if (!targets.size) return;
    const now = new Date().toISOString();
    setFarms((current) =>
      current.map((farm) =>
        targets.has(farm.id) && farm.groupId !== groupId
          ? { ...farm, groupId, updatedAt: now }
          : farm,
      ),
    );
  }

  function clearGroupMembership(groupId: string) {
    const now = new Date().toISOString();
    setFarms((current) =>
      current.map((farm) =>
        farm.groupId === groupId ? { ...farm, groupId: null, updatedAt: now } : farm,
      ),
    );
  }

  function normalizeGroupMemberships(validGroupIds: Iterable<string>) {
    const valid = new Set(validGroupIds);
    setFarms((current) => {
      let changed = false;
      const now = new Date().toISOString();
      const next = current.map((farm) => {
        if (!farm.groupId || valid.has(farm.groupId)) return farm;
        changed = true;
        return { ...farm, groupId: null, updatedAt: now };
      });
      return changed ? next : current;
    });
  }

  return {
    farms,
    addFarm,
    updateFarm,
    deleteFarm,
    deleteFarms,
    assignGroup,
    clearGroupMembership,
    normalizeGroupMemberships,
    storageError,
  };
}
