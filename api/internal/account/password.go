package account

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"fmt"
	"strings"
	"unicode/utf8"

	"golang.org/x/crypto/argon2"
	"golang.org/x/crypto/bcrypt"
)

const (
	passwordMinimum = 10
	passwordMaximum = 256
	argonKeyBytes   = 32
	argonSaltBytes  = 16
	hashesAtOnce    = 4
)

type passwordCost struct {
	memory uint32
	passes uint32
}

var standardPasswordCost = passwordCost{memory: 19 * 1024, passes: 2}

var hashing = make(chan struct{}, hashesAtOnce)

func validatePassword(password string) error {
	length := utf8.RuneCountInString(password)
	switch {
	case length == 0:
		return FieldError{Field: "password", Message: "Enter a password."}
	case length < passwordMinimum:
		return FieldError{Field: "password", Message: fmt.Sprintf("Use at least %d characters.", passwordMinimum)}
	case length > passwordMaximum:
		return FieldError{Field: "password", Message: fmt.Sprintf("Use at most %d characters.", passwordMaximum)}
	}
	return nil
}

func argonKey(password string, salt []byte, cost passwordCost) []byte {
	hashing <- struct{}{}
	defer func() { <-hashing }()
	return argon2.IDKey([]byte(password), salt, cost.passes, cost.memory, 1, argonKeyBytes)
}

func hashPassword(password string, cost passwordCost) (string, error) {
	salt := make([]byte, argonSaltBytes)
	if _, err := rand.Read(salt); err != nil {
		return "", fmt.Errorf("make password salt: %w", err)
	}
	return fmt.Sprintf("$argon2id$v=%d$m=%d,t=%d,p=1$%s$%s", argon2.Version, cost.memory, cost.passes,
		base64.RawStdEncoding.EncodeToString(salt),
		base64.RawStdEncoding.EncodeToString(argonKey(password, salt, cost))), nil
}

// passwords saved before argon2 are bcrypt over a SHA-256 digest, and stale asks for a new hash
func checkPassword(stored, password string, cost passwordCost) (matches, stale bool) {
	if !strings.HasPrefix(stored, "$argon2id$") {
		matches = bcrypt.CompareHashAndPassword([]byte(stored), passwordMaterial(password)) == nil
		return matches, matches
	}
	parts := strings.Split(stored, "$")
	if len(parts) != 6 {
		return false, false
	}
	var used passwordCost
	if _, err := fmt.Sscanf(parts[3], "m=%d,t=%d,p=1", &used.memory, &used.passes); err != nil {
		return false, false
	}
	salt, saltErr := base64.RawStdEncoding.DecodeString(parts[4])
	key, keyErr := base64.RawStdEncoding.DecodeString(parts[5])
	if saltErr != nil || keyErr != nil {
		return false, false
	}
	matches = subtle.ConstantTimeCompare(argonKey(password, salt, used), key) == 1
	return matches, matches && used != cost
}
