package ipc

import "encoding/base64"

// decodeBase64 accepts both std and url-safe encodings so the frontend can
// pick whichever is convenient.
func decodeBase64(s string) ([]byte, error) {
	if data, err := base64.StdEncoding.DecodeString(s); err == nil {
		return data, nil
	}
	return base64.URLEncoding.DecodeString(s)
}
