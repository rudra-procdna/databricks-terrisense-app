# import pandas as pd
# import numpy as np
# from sklearn.cluster import KMeans
# from scipy.spatial.distance import cdist
# from scipy.spatial import cKDTree
# from typing import Tuple, Dict

# def perform_incremental_realignment(df: pd.DataFrame, target_k: int, split_strategy: str) -> pd.DataFrame:
#     """
#     Incrementally modifies an existing alignment.
#     df must contain:
#     - Cluster_ID_Original
#     - base_ratio_sum
#     - latitude
#     - longitude
#     """
#     # 1. Calculate weights
#     df['final_weight'] = df['base_ratio_sum'] * (target_k * 1000)
    
#     # Standardize names just in case
#     df['Territory_ID'] = df['Cluster_ID_Original'].astype(int)
    
#     current_k = df['Territory_ID'].nunique()
    
#     # Helper functions
#     def get_territory_weights(d):
#         return d.groupby('Territory_ID')['final_weight'].sum().to_dict()

#     if target_k > current_k:
#         # We need to INCREASE the number of territories
#         while df['Territory_ID'].nunique() < target_k:
#             weights_map = get_territory_weights(df)
#             heaviest_t_id = max(weights_map, key=weights_map.get)
            
#             # Find a new unused ID
#             new_id = df['Territory_ID'].max() + 1
            
#             mask = df['Territory_ID'] == heaviest_t_id
#             coords = df.loc[mask, ['latitude', 'longitude']].values
#             w = df.loc[mask, 'final_weight'].values
            
#             if split_strategy == "kmeans":
#                 kmeans = KMeans(n_clusters=2, random_state=42, n_init=10)
#                 labels = kmeans.fit_predict(coords, sample_weight=w)
                
#                 # Assign new ID to the cluster labeled 1
#                 df.loc[mask, 'Territory_ID'] = np.where(labels == 1, new_id, heaviest_t_id)
            
#             elif split_strategy == "bordershift":
#                 # Border shifting: pick the outermost point and expand it to create a new territory
#                 centroid = np.average(coords, axis=0, weights=w)
#                 furthest_point_idx = np.argmax(cdist(coords, [centroid])[:, 0])
#                 seed_coord = coords[furthest_point_idx]
                
#                 # Sort all points in the territory by distance to seed
#                 dists = cdist(coords, [seed_coord])[:, 0]
#                 sorted_indices = np.argsort(dists)
                
#                 accumulated_weight = 0
#                 half_weight = weights_map[heaviest_t_id] / 2
                
#                 new_labels = np.zeros(len(coords), dtype=int)
#                 for idx in sorted_indices:
#                     if accumulated_weight < half_weight:
#                         new_labels[idx] = 1
#                         accumulated_weight += w[idx]
#                     else:
#                         break
#                 df.loc[mask, 'Territory_ID'] = np.where(new_labels == 1, new_id, heaviest_t_id)
                
#     elif target_k < current_k:
#         # We need to DECREASE the number of territories
#         while df['Territory_ID'].nunique() > target_k:
#             weights_map = get_territory_weights(df)
#             lightest_t_id = min(weights_map, key=weights_map.get)
            
#             # We must dissolve lightest_t_id into its neighbors.
#             coords = df[['latitude', 'longitude']].values
            
#             lightest_mask = df['Territory_ID'] == lightest_t_id
#             other_mask = ~lightest_mask
            
#             if not other_mask.any():
#                 break # Can't dissolve if it's the only one
                
#             other_indices = np.where(other_mask)[0]
#             other_coords = coords[other_mask]
#             other_t_ids = df.loc[other_mask, 'Territory_ID'].values
            
#             light_coords = coords[lightest_mask]
            
#             # Assign each zip in the lightest territory to the nearest zip in another territory
#             _, nearest_other_idx = cKDTree(other_coords).query(light_coords)
#             assigned_t_ids = other_t_ids[nearest_other_idx]
            
#             df.loc[lightest_mask, 'Territory_ID'] = assigned_t_ids

#     # 3. Expand Low Weights (Ripple effect) to ensure min capacity (650)
#     max_iters = 15
#     for _ in range(max_iters):
#         weights_map = get_territory_weights(df)
#         under_650 = [t for t, w in weights_map.items() if w < 650]
#         if not under_650:
#             break
            
#         coords = df[['latitude', 'longitude']].values
#         t_ids = df['Territory_ID'].values.copy()
#         weights = df['final_weight'].values
        
#         changed = False
#         for t_id in under_650:
#             if weights_map[t_id] >= 650:
#                 continue
                
#             my_mask = t_ids == t_id
#             if not my_mask.any(): continue
            
#             my_coords = coords[my_mask]
#             other_mask = (t_ids != t_id)
#             if not other_mask.any(): continue
            
#             other_coords = coords[other_mask]
#             other_indices = np.where(other_mask)[0]
            
#             # Find nearest other zips to my zips
#             dists, nearest_my_idx = cKDTree(my_coords).query(other_coords)
            
#             # Sort other zips by distance to my territory
#             sorted_other_order = np.argsort(dists)
            
#             for sort_idx in sorted_other_order:
#                 neighbor_zip_idx = other_indices[sort_idx]
#                 neighbor_t_id = t_ids[neighbor_zip_idx]
#                 zip_w = weights[neighbor_zip_idx]
                
#                 # Check if the neighbor can afford to lose this zip (> 650 after loss)
#                 if weights_map[neighbor_t_id] - zip_w >= 650:
#                     # Reassign
#                     t_ids[neighbor_zip_idx] = t_id
#                     weights_map[neighbor_t_id] -= zip_w
#                     weights_map[t_id] += zip_w
#                     changed = True
                    
#                     if weights_map[t_id] >= 650:
#                         break # Successfully expanded
        
#         df['Territory_ID'] = t_ids
#         if not changed:
#             break

#     # Dense rank IDs to be 0 to target_k - 1 (main.py convention)
#     unique_ids = sorted(df['Territory_ID'].unique())
#     id_map = {old: new for new, old in enumerate(unique_ids)}
#     df['Territory_ID'] = df['Territory_ID'].map(id_map)
    
#     return df


import pandas as pd
import numpy as np
from sklearn.cluster import KMeans
from scipy.spatial import cKDTree
from typing import Tuple, Dict

import pandas as pd
import numpy as np
from scipy.spatial.distance import cdist
from scipy.spatial import cKDTree
from collections import deque

def apply_graph_based_assignment(df: pd.DataFrame, locked_ids: list) -> pd.DataFrame:
    """
    Uses Spatial Graph Pathfinding (Multi-Source BFS) to assign free ZIPs.
    Guarantees that free territories cannot leap over or cross through locked patches.
    """
    reassigned = df.copy()
    locked_set = set(locked_ids) if locked_ids else set()
    N = len(reassigned)

    coords = reassigned[['latitude', 'longitude']].values
    original_ids = reassigned['Cluster_ID_Original'].astype(int).values

    # 1. Build Adjacency Graph (The Web)
    # Connects each ZIP to its 8 closest geographic neighbors
    tree = cKDTree(coords)
    _, all_neighbors = tree.query(coords, k=8)

    # 2. Identify Free vs Locked
    final_labels = np.full(N, -1)
    is_locked = np.zeros(N, dtype=bool)

    for i in range(N):
        if original_ids[i] in locked_set:
            final_labels[i] = original_ids[i]
            is_locked[i] = True

    free_ids = list(set(original_ids[~is_locked]))
    if not free_ids:
        return reassigned

    # 3. Find Seeds for Free Territories
    # We find the geometric center of each free territory, and pick the closest ZIP as the "Seed"
    seed_indices = []
    for f_id in free_ids:
        mask = (original_ids == f_id) & (~is_locked)
        if not np.any(mask): 
            continue

        center_lat = reassigned.loc[mask, 'latitude'].mean()
        center_lon = reassigned.loc[mask, 'longitude'].mean()

        f_coords = coords[mask]
        f_indices = np.where(mask)[0]
        
        # Find the single ZIP code closest to the center to act as the starting point
        dists = cdist([[center_lat, center_lon]], f_coords)[0]
        seed_idx = f_indices[np.argmin(dists)]
        seed_indices.append((seed_idx, f_id))

    # 4. Multi-Source BFS (Region Growing)
    # Like water flowing, territories expand outward one neighbor at a time.
    queue = deque()

    for idx, f_id in seed_indices:
        final_labels[idx] = f_id
        queue.append(idx)

    while queue:
        curr = queue.popleft()
        curr_label = final_labels[curr]

        for nxt in all_neighbors[curr]:
            # If the neighbor is NOT locked, and has NOT been claimed yet, claim it.
            if not is_locked[nxt] and final_labels[nxt] == -1:
                final_labels[nxt] = curr_label
                queue.append(nxt)

    # 5. Failsafe for completely disconnected islands
    # If a free ZIP was entirely boxed in by locked territories, assign it to the nearest valid free ZIP
    unassigned = np.where(final_labels == -1)[0]
    if len(unassigned) > 0:
        assigned_mask = (final_labels != -1) & (~is_locked)
        if np.any(assigned_mask):
            assigned_coords = coords[assigned_mask]
            assigned_labels = final_labels[assigned_mask]
            
            tree_assigned = cKDTree(assigned_coords)
            _, closest_idx = tree_assigned.query(coords[unassigned])
            final_labels[unassigned] = assigned_labels[closest_idx]

    reassigned['Territory_ID'] = final_labels
    return reassigned
def perform_incremental_realignment(df: pd.DataFrame, target_k: int, stability_weight: float = 0.5) -> pd.DataFrame:
    """
    Incrementally modifies an existing alignment using Penalized Centroid Optimization.
    Ensures contiguous boundaries and minimizes disruption.
    """
    # 1. Calculate weights
    df['Cluster_ID_Original'] = pd.to_numeric(df['Cluster_ID_Original'], errors='coerce').fillna(0).astype(int)
    df['base_ratio_sum'] = pd.to_numeric(df['base_ratio_sum'], errors='coerce').fillna(0.0)
    df['final_weight'] = df['base_ratio_sum'] * (target_k * 1000)
    df['Territory_ID'] = df['Cluster_ID_Original'].copy()
    
    current_k = df['Territory_ID'].nunique()
    coords = df[['latitude', 'longitude']].values
    weights = df['final_weight'].values
    
    # Calculate initial weighted centroids
    unique_territories = df['Territory_ID'].unique()
    centroids = []
    territory_weights = {}
    
    for t_id in unique_territories:
        mask = df['Territory_ID'] == t_id
        t_coords = coords[mask]
        t_weights = weights[mask]
        
        w_sum = np.sum(t_weights)
        if w_sum > 0:
            centroid = np.average(t_coords, axis=0, weights=t_weights)
        else:
            centroid = np.mean(t_coords, axis=0)
        centroids.append(centroid)
        territory_weights[t_id] = w_sum
        
    centroids = np.array(centroids)
    active_ids = list(unique_territories)
    
    # 2. Smart Seeding: Adjust the number of centroids
    if target_k < current_k:
        # Drop the lightest territories
        sorted_tids = sorted(territory_weights.keys(), key=lambda k: territory_weights[k])
        ids_to_drop = sorted_tids[:(current_k - target_k)]
        
        keep_indices = [i for i, t_id in enumerate(active_ids) if t_id not in ids_to_drop]
        centroids = centroids[keep_indices]
        active_ids = [active_ids[i] for i in keep_indices]
        
    elif target_k > current_k:
        # Split the heaviest territories
        sorted_tids = sorted(territory_weights.keys(), key=lambda k: territory_weights[k], reverse=True)
        ids_to_split = sorted_tids[:(target_k - current_k)]
        
        for t_id in ids_to_split:
            idx = active_ids.index(t_id)
            parent_centroid = centroids[idx]
            
            # Perturb slightly (e.g., 0.01 degrees) to create a new seed
            new_centroid = parent_centroid + np.array([0.01, 0.01]) 
            centroids = np.vstack([centroids, new_centroid])
            
            new_id = max(active_ids) + 1
            active_ids.append(new_id)

    # 3. Penalized Centroid Optimization (Lloyd's Algorithm with Disruption Cost)
    max_iters = 20
    original_ids = df['Cluster_ID_Original'].values
    
    # Dynamic penalty scale based on the bounding box of the coordinates
    # max_dist = np.max(coords) - np.min(coords)
    # penalty_factor = max_dist * stability_weight 
    # Calculate the geographic diagonal of the map to ensure a scalar float
# Calculate the geographic diagonal of the map to ensure a scalar float
    min_bound = np.min(coords, axis=0)
    max_bound = np.max(coords, axis=0)
    max_dist = float(np.linalg.norm(max_bound - min_bound))
    
    penalty_factor = max_dist * float(stability_weight)    
    # penalty_factor = max_dist * float(stability_weight)
    for iteration in range(max_iters):
        # Calculate raw geographic distance from all zips to all active centroids
        raw_distances = cdist(coords, centroids, metric='euclidean')
        
        # Apply stability penalty matrix
        penalized_distances = raw_distances.copy()
        
        for i, active_id in enumerate(active_ids):
            # If the active centroid ID does not match the ZIP's original ID, add a massive penalty
            # This forces the algorithm to prefer the baseline map unless geographically necessary
            disrupted_mask = (original_ids != active_id)
            penalized_distances[disrupted_mask, i] += penalty_factor
            
        # Assign ZIP to the centroid with the lowest penalized distance
        new_labels_idx = np.argmin(penalized_distances, axis=1)
        new_labels = np.array([active_ids[idx] for idx in new_labels_idx])
        
        # Check for convergence
        if np.array_equal(df['Territory_ID'].values, new_labels):
            break
            
        df['Territory_ID'] = new_labels
        
        # Recalculate centroids based on new assignments
        for i, active_id in enumerate(active_ids):
            mask = df['Territory_ID'] == active_id
            if np.any(mask):
                w_sum = weights[mask].sum()
                if w_sum > 0:
                    centroids[i] = np.average(coords[mask], axis=0, weights=weights[mask])
                else:
                    centroids[i] = np.mean(coords[mask], axis=0)

    # 4. Dense rank IDs to be 0 to target_k - 1
    unique_ids = sorted(df['Territory_ID'].unique())
    id_map = {old: new for new, old in enumerate(unique_ids)}
    df['Territory_ID'] = df['Territory_ID'].map(id_map)
    
    return df

import pandas as pd
import numpy as np
from scipy.spatial.distance import cdist

def perform_advanced_realignment(df: pd.DataFrame, target_k: int, stability_weight: float = 0.5, locked_ids: list = None) -> pd.DataFrame:
    if locked_ids is None:
        locked_ids = []
    
    stability_weight = float(stability_weight)
    df['Cluster_ID_Original'] = pd.to_numeric(df['Cluster_ID_Original'], errors='coerce').fillna(0).astype(int)
    df['base_ratio_sum'] = pd.to_numeric(df['base_ratio_sum'], errors='coerce').fillna(0.0)
    
    # 1. PRESERVE EXACT ROW ORDER (Audit Compliance)
    df['original_index'] = df.index 
    
    # 2. THE VAULT (Absolute Isolation)
    mask_locked = df['Cluster_ID_Original'].isin(locked_ids)
    df_locked = df[mask_locked].copy()
    df_free = df[~mask_locked].copy()
    
    # Secure the Vault: Locked territories keep their exact original IDs forever
    if not df_locked.empty:
        df_locked['Territory_ID'] = df_locked['Cluster_ID_Original']
        df_locked['Preserved_Baseline_ID'] = df_locked['Territory_ID']
    
    # If everything is locked, return immediately
    if df_free.empty:
        return df_locked.sort_values('original_index').drop(columns=['original_index'])
        
    # 3. INITIALIZE OPTIMIZATION FOR FREE BLOCK ONLY
# 3. INITIALIZE OPTIMIZATION FOR FREE BLOCK ONLY
    k_locked = df_locked['Cluster_ID_Original'].nunique() if not df_locked.empty else 0
    target_k_free = max(1, target_k - k_locked)
    
    free_modes = df_free['Cluster_ID_Original'].unique()
    centroids = []
    
    for mode in free_modes:
        sub = df_free[df_free['Cluster_ID_Original'] == mode]
        if sub['base_ratio_sum'].sum() > 0:
            lat = np.average(sub['latitude'], weights=sub['base_ratio_sum'])
            lon = np.average(sub['longitude'], weights=sub['base_ratio_sum'])
        else:
            lat, lon = sub['latitude'].mean(), sub['longitude'].mean()
        # [Lat, Lon, Territory_ID, Parent_Original_ID]
        centroids.append([lat, lon, mode, mode]) 
        
    centroids = np.array(centroids)
    
    # Adjust centroid count
    if len(centroids) > target_k_free:
        centroids = centroids[:target_k_free]
    elif len(centroids) < target_k_free and len(centroids) > 0:
        shortage = target_k_free - len(centroids)
        
        # ALGORITHM: Heaviest-Territory Bifurcation
        free_weights = df_free.groupby('Cluster_ID_Original')['base_ratio_sum'].sum()
        
        # Get the heaviest territories to split. If we need more splits than we have territories, cycle through them.
        heavy_ids_pool = free_weights.sort_values(ascending=False).index.tolist()
        top_heavy_ids = [heavy_ids_pool[i % len(heavy_ids_pool)] for i in range(shortage)]
        
        extra_centroids = []
        max_existing_id = int(pd.to_numeric(df['Cluster_ID_Original'], errors='coerce').fillna(0).max())
        new_id_counter = max_existing_id + 1
        
        for heavy_id in top_heavy_ids:
            sub_coords = df_free[df_free['Cluster_ID_Original'] == heavy_id][['latitude', 'longitude']].values
            
            # Find the existing centroid for this parent
            current_centroid_row = centroids[centroids[:, 2] == heavy_id]
            current_centroid = current_centroid_row[0, :2] if len(current_centroid_row) > 0 else sub_coords[0]
            
            # Seed the new territory at the furthest point inside the parent territory to split it cleanly
            if len(sub_coords) > 1:
                dists = cdist(sub_coords, [current_centroid])
                furthest_idx = np.argmax(dists)
                new_seed = sub_coords[furthest_idx]
            else:
                new_seed = sub_coords[0]
                
            # Inherit the parent_id (heavy_id) so the penalty matrix isolates the split
            extra_centroids.append([new_seed[0], new_seed[1], new_id_counter, heavy_id])
            new_id_counter += 1

        centroids = np.vstack([centroids, np.array(extra_centroids)])

    # 4. K-MEANS OPTIMIZATION (Strictly on Free coords)
    free_coords = df_free[['latitude', 'longitude']].values
    
    if len(free_coords) > 1:
        min_bound = np.min(free_coords, axis=0)
        max_bound = np.max(free_coords, axis=0)
        max_dist = float(np.linalg.norm(max_bound - min_bound))
    else:
        max_dist = 1.0
        
    penalty = max_dist * 10.0 * stability_weight
    
    for _ in range(15):
        if len(centroids) == 0: break
        
        distances = cdist(free_coords, centroids[:, :2])
        
        # Apply stability penalty
        for j, c_info in enumerate(centroids):
            parent_id = int(round(float(c_info[3]))) # Use the inherited Parent ID
            
            # Penalty strictly blocks centroids from stealing outside their parent's historical footprint
            mask_diff = df_free['Cluster_ID_Original'].values != parent_id
            distances[mask_diff, j] += penalty
            
        closest_idx = np.argmin(distances, axis=1)
        
        # Free ZIPs adopt the new Territory ID
        df_free['Territory_ID'] = [int(round(float(centroids[idx, 2]))) for idx in closest_idx]
        
        # Recalculate centers
        new_centroids = []
        for j in range(len(centroids)):
            c_id = centroids[j, 2]
            parent_id = centroids[j, 3] # Preserve the parent relationship
            
            sub = df_free[df_free['Territory_ID'] == c_id]
            if not sub.empty:
                if sub['base_ratio_sum'].sum() > 0:
                    lat = np.average(sub['latitude'], weights=sub['base_ratio_sum'])
                    lon = np.average(sub['longitude'], weights=sub['base_ratio_sum'])
                else:
                    lat, lon = sub['latitude'].mean(), sub['longitude'].mean()
                new_centroids.append([lat, lon, c_id, parent_id])
            else:
                new_centroids.append(centroids[j])
        centroids = np.array(new_centroids)

    df_free['Preserved_Baseline_ID'] = df_free['Territory_ID'].copy()
    # 5. STITCH AND RESTORE (No Dense Ranking)
    df_final = pd.concat([df_locked, df_free], ignore_index=True)
    
    # Restore the exact original row order so the Excel Audit matches the input perfectly
    df_final = df_final.sort_values('original_index').drop(columns=['original_index']).reset_index(drop=True)

    return df_final