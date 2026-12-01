import numpy as np
from sklearn.cluster import KMeans
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import silhouette_score

class ClusteringModel:
    """
    K-Means clustering model for zoning vegetation density.
    Scales features and deterministically ranks clusters by mean canopy cover.
    """
    CATEGORY_MAPS = {
        1: ["Medium"],
        2: ["Low", "High"],
        3: ["Low", "Medium", "High"],
        4: ["Very Low", "Low", "Medium", "High"],
        5: ["Very Low", "Low", "Moderate", "High", "Dense"],
        6: ["Very Low", "Low", "Moderate", "Medium", "High", "Dense"]
    }

    def __init__(self, n_clusters=3, random_state=42):
        self.n_clusters = max(2, min(int(n_clusters), 6))
        self.scaler = StandardScaler()
        self.random_state = random_state
        self.model = KMeans(n_clusters=self.n_clusters, n_init=10, random_state=random_state)
        self.silhouette_score_val = None

    def fit_predict(self, zones):
        """
        Fits K-Means on [mean_ndvi, canopy_percent] and assigns
        sorted semantic categories to CityZone instances.
        """
        if not zones:
            return zones

        # Feature matrix: [mean_ndvi, canopy_percent]
        X = np.array([[z.mean_ndvi, z.canopy_percent] for z in zones], dtype=float)
        X_scaled = self.scaler.fit_transform(X)

        # Ensure effective k does not exceed unique feature points or zone count
        unique_points = len(np.unique(np.round(X_scaled, 6), axis=0))
        effective_k = max(1, min(self.n_clusters, len(zones), unique_points))

        if effective_k == 1:
            self.silhouette_score_val = None
            for zone in zones:
                zone.cluster = 0
                zone.category = "Medium"
            return zones

        if effective_k != self.model.n_clusters:
            self.model = KMeans(n_clusters=effective_k, n_init=10, random_state=self.random_state)

        labels = self.model.fit_predict(X_scaled)

        # Calculate silhouette score safely (sampled for large datasets to stay fast)
        if len(zones) > effective_k:
            try:
                sample_n = min(len(zones), 1000)
                self.silhouette_score_val = round(
                    float(silhouette_score(X_scaled, labels, sample_size=sample_n, random_state=self.random_state)),
                    3
                )
            except Exception:
                self.silhouette_score_val = None
        else:
            self.silhouette_score_val = None

        # Calculate mean canopy for each cluster to order them from lowest to highest
        means = {c: float(X[labels == c, 1].mean()) if np.any(labels == c) else 0.0 for c in range(effective_k)}
        order = sorted(means, key=means.get)

        # Assign semantic labels
        labels_list = self.CATEGORY_MAPS.get(effective_k, [f"Cluster {i+1}" for i in range(effective_k)])
        name_for = {c: labels_list[i] for i, c in enumerate(order)}

        for zone, c in zip(zones, labels):
            zone.cluster = int(c)
            zone.category = name_for[c]

        return zones
