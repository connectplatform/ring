/**
 * Update Entity Service
 * 
 * Updates entity with role-based access control
 * Uses DatabaseService abstraction layer
 */

import { Entity } from '@/features/entities/types'
import { auth } from '@/auth'
import { assertKnownUserRole, isPlatformAdmin } from '@/features/auth/user-role'
import { assertEntityVisibilityPatch } from '@/features/entities/lib/entity-permissions'
import { checkEntityOwnership } from '../utils/entity-utils'
import { syncEntityDiscovery } from '@/features/entities/lib/entity-mutation-sync'
import { deleteRemovedGalleryFiles } from '@/lib/file/delete-replaced-file'
import { db } from '@/lib/database'

function storedUrl(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * Updates an entity by its ID in Firestore, enforcing role-based access control.
 * 
 * @param {string} id - The unique identifier of the entity to update.
 * @param {Partial<Entity>} data - Partial Entity object containing the fields to update.
 * @returns {Promise<boolean>} A promise that resolves to true if the update was successful, false otherwise.
 * @throws {Error} If the user is not authenticated or lacks the necessary permissions.
 * 
 * This function performs the following steps:
 * 1. Authenticates the user and retrieves their session using Auth.js v5.
 * 2. Retrieves the current entity data from Firestore.
 * 3. Checks if the user is either the entity creator or an admin.
 * 4. Updates the entity with the provided data using Firestore's merge functionality.
 * 5. Returns true if the update was successful, false otherwise.
 * 
 * User steps:
 * 1. User attempts to update an entity (e.g., through a form submission or API call).
 * 2. The function checks if the user is authenticated and has the necessary permissions.
 * 3. If authorized, the function updates the entity with the provided data.
 * 4. The user receives feedback on whether the update was successful.
 * 
 * Note: Only the entity creator or users with admin role can update entities.
 */
export async function updateEntity(id: string, data: Partial<Entity>): Promise<boolean> {
  try {
    console.log('Services: updateEntity - Starting update for ID:', id);

    // Step 1: Authenticate and get user session
    const session = await auth();
    if (!session || !session.user) {
      console.error('Services: updateEntity - Unauthorized access attempt');
      throw new Error('Unauthorized access');
    }

    const userRole = assertKnownUserRole(session.user.role);
    const userId = session.user.id;

    console.log(`Services: updateEntity - User authenticated with role ${userRole} and ID ${userId}`);

    // Step 2: Check permissions
    if (!isPlatformAdmin(userRole) && !(await checkEntityOwnership(userId, id))) {
      console.error('Services: updateEntity - Access denied for non-admin user attempting to update entity they did not create');
      throw new Error('Access denied. Only the entity creator or an admin can update this entity.');
    }

    assertEntityVisibilityPatch(userRole, {
      visibility: data.visibility,
      isConfidential: data.isConfidential,
    });

    const touchesGallery = Object.prototype.hasOwnProperty.call(data, 'gallery')
    let previousGallery: unknown
    let previousLogo: unknown
    let previousStoreLogo: unknown
    if (touchesGallery) {
      const existing = await db().findDocById<Record<string, unknown>>('entities', id)
      if (existing.success && existing.data) {
        previousGallery = existing.data.gallery
        previousLogo = existing.data.logo
        previousStoreLogo = existing.data.storeLogo
      }
    }

    // Step 3: Update entity using db.command() abstraction
    const result = await db().updateDoc('entities', id, data, { merge: true })

    if (!result.success) {
      throw new Error(result.error?.message || 'Failed to update entity');
    }

    if (touchesGallery) {
      const patch = data as Partial<Entity> & { storeLogo?: unknown }
      const savedLogo = Object.prototype.hasOwnProperty.call(data, 'logo') ? patch.logo : previousLogo
      const savedStoreLogo = Object.prototype.hasOwnProperty.call(data, 'storeLogo')
        ? patch.storeLogo
        : previousStoreLogo
      await deleteRemovedGalleryFiles(previousGallery, patch.gallery, [
        storedUrl(savedLogo),
        storedUrl(savedStoreLogo),
      ])
    }

    console.log('Services: updateEntity - Entity updated successfully');

    const { mapDbDocumentToSerializedEntity } = await import('@/features/entities/lib/entity-db-mapper')
    const fresh = await db().findDocById('entities', id)
    const snippet =
      fresh.success && fresh.data
        ? (mapDbDocumentToSerializedEntity(fresh.data as { id: string } & object) as unknown as Record<
            string,
            unknown
          >)
        : null
    await syncEntityDiscovery({ entityId: id, event: 'updated', snippet })

    return true; // Indicate successful update

  } catch (error) {
    console.error('Services: updateEntity - Error updating entity:', error);
    throw error instanceof Error ? error : new Error('Unknown error occurred while updating entity');
  }
}

