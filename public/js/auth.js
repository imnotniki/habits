// Form switching functions
function showLogin() {
    document.getElementById('login-section').style.display = 'block';
    document.getElementById('register-section').style.display = 'none';
    clearMessage();
}

function showRegister() {
    document.getElementById('login-section').style.display = 'none';
    document.getElementById('register-section').style.display = 'block';
    clearMessage();
}

// Message display functions
function showMessage(message, type = 'info') {
    const messageDiv = document.getElementById('message');
    messageDiv.textContent = message;
    messageDiv.className = `message ${type}`;
    messageDiv.style.display = 'block';
}

function clearMessage() {
    const messageDiv = document.getElementById('message');
    messageDiv.style.display = 'none';
    messageDiv.textContent = '';
    messageDiv.className = 'message';
}

// Form submission handlers
document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const formData = new FormData(e.target);
    const loginData = {
        username: formData.get('username'),
        password: formData.get('password')
    };

    try {
        const response = await fetch('/moodtracker/login', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(loginData)
        });

        const result = await response.json();

        if (result.success) {
            showMessage('Login successful! Redirecting...', 'success');
            // Store user info in sessionStorage for future use
            sessionStorage.setItem('user', JSON.stringify(result.user));
            
            // Redirect to dashboard or main app (you can customize this)
            setTimeout(() => {
                // For now, just show a success message
                showMessage('Welcome back, ' + result.user.username + '!', 'success');
                // window.location.href = '/moodtracker/dashboard'; // Uncomment when you create dashboard
            }, 1000);
        } else {
            showMessage(result.message, 'error');
        }
    } catch (error) {
        console.error('Login error:', error);
        showMessage('An error occurred. Please try again.', 'error');
    }
});

document.getElementById('register-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const formData = new FormData(e.target);
    const registerData = {
        username: formData.get('username'),
        password: formData.get('password'),
        confirmPassword: formData.get('confirmPassword')
    };

    // Client-side validation
    if (registerData.password !== registerData.confirmPassword) {
        showMessage('Passwords do not match!', 'error');
        return;
    }

    try {
        const response = await fetch('/moodtracker/register', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(registerData)
        });

        const result = await response.json();

        if (result.success) {
            showMessage('Registration successful! You can now login.', 'success');
            // Clear the form
            e.target.reset();
            // Switch to login form after a delay
            setTimeout(() => {
                showLogin();
            }, 2000);
        } else {
            showMessage(result.message, 'error');
        }
    } catch (error) {
        console.error('Registration error:', error);
        showMessage('An error occurred. Please try again.', 'error');
    }
});

// Check if user is already logged in when page loads
document.addEventListener('DOMContentLoaded', () => {
    const user = sessionStorage.getItem('user');
    if (user) {
        const userData = JSON.parse(user);
        showMessage(`Welcome back, ${userData.username}!`, 'info');
        // You can redirect to dashboard here if it exists
        // window.location.href = '/moodtracker/dashboard';
    }
});