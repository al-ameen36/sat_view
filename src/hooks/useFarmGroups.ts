import { useEffect, useState } from 'react';
import { createGroupId, parseStoredGroups } from '../groups';
import type { FarmGroup, FarmGroupDetails } from '../types';

const STORAGE_KEY = 'farmsat.groups.v1';

function readGroups() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return {
      groups: stored ? parseStoredGroups(JSON.parse(stored)) : [],
      error: '',
      ready: true,
    };
  } catch {
    return {
      groups: [],
      error: 'Saved farm groups could not be read. Groups will remain available for this session.',
      ready: false,
    };
  }
}

export default function useFarmGroups() {
  const [initial] = useState(readGroups);
  const [groups, setGroups] = useState(initial.groups);
  const [storageError, setStorageError] = useState(initial.error);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(groups));
      setStorageError('');
    } catch {
      setStorageError(
        'Browser storage is unavailable. Farm groups will be lost when this page is closed.',
      );
    }
  }, [groups]);

  function addGroup(
    details: FarmGroupDetails,
    id = createGroupId(groups.map((group) => group.id)),
  ) {
    const now = new Date().toISOString();
    const group: FarmGroup = {
      id,
      name: details.name.trim(),
      color: details.color ?? null,
      createdAt: now,
      updatedAt: now,
    };
    setGroups((current) => [group, ...current.filter((item) => item.id !== group.id)]);
    return group;
  }

  function updateGroup(id: string, details: FarmGroupDetails) {
    setGroups((current) =>
      current.map((group) =>
        group.id === id
          ? {
              ...group,
              name: details.name.trim(),
              color: details.color ?? null,
              updatedAt: new Date().toISOString(),
            }
          : group,
      ),
    );
  }

  function deleteGroup(id: string) {
    setGroups((current) => current.filter((group) => group.id !== id));
  }

  return {
    groups,
    addGroup,
    updateGroup,
    deleteGroup,
    ready: initial.ready,
    storageError,
  };
}
